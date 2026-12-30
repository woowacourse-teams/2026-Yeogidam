package com.yeogidam.media.extraction.infrastructure;

import com.yeogidam.media.extraction.domain.LocationHint;
import com.yeogidam.media.extraction.domain.LocationHint.Basis;
import com.yeogidam.media.extraction.domain.LocationHint.Type;
import com.yeogidam.media.extraction.domain.PlaceSearchHint;
import com.yeogidam.place.domain.Address;
import com.yeogidam.place.domain.Place;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Predicate;
import java.util.stream.Stream;

/**
 * 국내 검색 결과가 단서가 말하는 가게인지 이름과 주소로 가린다. 카카오 검색과 Google 보조 검색이 함께 쓴다.
 * 건물 주소까지 같은 후보를 먼저 고르고, 이때는 이름의 글자가 비슷하기만 해도 받는다.
 * 주소로 고르지 못하면 위치 단서가 가리키는 곳(SearchArea) 안에서 이름이 맞는 첫 후보를 고르되,
 * 오타나 줄임말로 볼 만한 이름은 지역까지 맞아야 받는다.
 * 원문을 줄인 이름은 건물 주소가 같거나, 그 위치 안에 뒤에 업종만 붙은 가게가 하나뿐일 때만 견준다.
 * 지점을 적지 않은 브랜드는 그 위치 안의 매장으로 보고, 본점이 있으면 본점을 먼저 고른다.
 */
final class DomesticPlaceMatcher {

    private final PlaceSearchHint hint;
    private final SearchArea area;
    private final ComparableName originalName;
    private final List<ComparableName> names;
    private final List<ComparableName> shortNames;
    private final List<BuildingAddress> buildings;
    private final List<BuildingAddress> captionBuildings;

    DomesticPlaceMatcher(PlaceSearchHint hint, SearchArea area) {
        this.hint = hint;
        this.area = area;
        List<ComparableName> notations = new ComparableName(hint.nameInCaption()).notations();
        this.originalName = notations.getFirst();
        this.names = comparableNames(notations, hint.searchNames());
        this.shortNames = shortNames(names, hint.searchNames());
        this.buildings = buildingsOf(hint, basis -> true);
        this.captionBuildings = buildingsOf(hint, basis -> basis == Basis.CAPTION);
    }

    // "장가네생삼겹"을 "장가네"로 줄인 검색어까지 견주면 "장가네뒷고기"도 맞는 가게가 된다. 앞선 이름을 줄인 검색어는 shortNames로 따로 둔다.
    private static List<ComparableName> comparableNames(List<ComparableName> notations, List<String> searchNames) {
        List<ComparableName> names = new ArrayList<>(notations);
        for (String searchName : searchNames) {
            ComparableName name = new ComparableName(searchName);
            if (names.stream().noneMatch(previous -> previous.normalized().contains(name.normalized()))) {
                names.add(name);
            }
        }
        return List.copyOf(names);
    }

    private static List<ComparableName> shortNames(List<ComparableName> names, List<String> searchNames) {
        return searchNames.stream()
                .map(ComparableName::new)
                .filter(name -> !name.normalized().isEmpty() && !names.contains(name))
                .toList();
    }

    private static List<BuildingAddress> buildingsOf(PlaceSearchHint hint, Predicate<Basis> basisFilter) {
        return hint.locationHints().stream()
                .filter(location -> location.type() == Type.ADDRESS && basisFilter.test(location.basis()))
                .map(location -> BuildingAddress.find(location.value()))
                .flatMap(Optional::stream)
                .toList();
    }

    Optional<Place> findMatch(List<Place> candidates) {
        List<Place> inSameBuilding = candidates.stream()
                .filter(place -> isIn(buildings, place))
                .toList();
        return findFirst(inSameBuilding, ComparableName::isSameNameAs)
                .or(() -> findFirst(inSameBuilding, ComparableName::isNearNameOf))
                .or(() -> findFirst(inSameBuilding, ComparableName::sharesMostLettersWith))
                .or(() -> findByShortNameIn(inSameBuilding))
                .or(() -> findByName(inArea(candidates), hint.locationHints().isEmpty()));
    }

    /**
     * "종로 자이온"처럼 앞에 적은 지역이나 "오밀베이커리"처럼 뒤에 붙은 업종을 떼고 견준다.
     * "미광"과 "미광순대"처럼 다른 가게와도 맞을 수 있어, 위치를 알고 그 안의 후보가 하나일 때만 고른다.
     */
    Optional<Place> findByShortName(List<Place> candidates) {
        if (!area.isKnown()) {
            return Optional.empty();
        }
        ComparableName withoutRegion = originalName.withoutWords(regionValues());
        List<Place> places = inArea(candidates).stream()
                .filter(place -> !isOnlyRegionName(place) && !isOtherBranch(place))
                .toList();
        // "목화반점"과 "목화반점 주차장"이 함께 나오면 이름이 같은 쪽이 그 가게다
        List<Place> sameBrand = distinct(places, place -> withoutRegion.hasSameBrandAs(nameOf(place)));
        if (!sameBrand.isEmpty()) {
            return onlyOne(sameBrand);
        }
        List<Place> withCategory = distinct(places, place ->
                withoutRegion.isFollowedByCategoryIn(nameOf(place), place.profile().category()));
        if (!withCategory.isEmpty()) {
            return onlyOne(withCategory);
        }
        return onlyOne(distinct(places, this::isShortNameWithCategory));
    }

    private Optional<Place> findByShortNameIn(List<Place> inSameBuilding) {
        return inSameBuilding.stream()
                .filter(place -> shortNames.stream().anyMatch(name -> name.isSameNameAs(nameOf(place))))
                .findFirst();
    }

    // "콩코드 아그작 라떼"를 줄인 "콩코드"는 "콩코드커피"와 맞지만, "콩코드 베이커리"를 줄인 "콩코드"는 업종이 달라 맞지 않는다.
    private boolean isShortNameWithCategory(Place place) {
        String category = place.profile().category();
        return !originalName.hasOtherCategoryThan(category)
                && shortNames.stream().anyMatch(name -> name.isFollowedByCategoryIn(nameOf(place), category));
    }

    // 같은 가게가 여러 검색에서 되풀이해 나오므로 장소 ID로 한 번만 센다
    private List<Place> distinct(List<Place> places, Predicate<Place> filter) {
        Map<String, Place> distinct = new LinkedHashMap<>();
        places.stream()
                .filter(filter)
                .forEach(place -> distinct.putIfAbsent(place.externalSource().placeId(), place));
        return List.copyOf(distinct.values());
    }

    private Optional<Place> onlyOne(List<Place> places) {
        return places.stream()
                .findFirst()
                .filter(place -> places.size() == 1);
    }

    /** 주소만으로 찾은 후보에서 고른다. 한 건물에 가게가 많을 수 있어 이름 전체가 비슷할 때만 받는다. */
    Optional<Place> findAtAddress(List<Place> candidates) {
        List<Place> atSameSpot = candidates.stream()
                .filter(place -> isIn(buildings, place) || isAtSameSpot(place))
                .toList();
        return findFirst(atSameSpot, ComparableName::hasSameBrandAs)
                .or(() -> findFirst(atSameSpot, ComparableName::isNearNameOf))
                .or(() -> findFirst(atSameSpot, this::hasSimilarLettersWithoutLocation));
    }

    // "브라운트리 안양 엔터식스점"과 "엔터식스안양역 라이브러리"는 주소에 적힌 건물 이름만 겹친다. 주소의 낱말을 빼고 견준다.
    private boolean hasSimilarLettersWithoutLocation(ComparableName hintName, ComparableName placeName) {
        List<String> locationWords = hint.locationHints().stream()
                .flatMap(location -> Arrays.stream(location.value().strip().split("\\s+")))
                .toList();
        return hintName.withoutParts(locationWords).hasSimilarLettersTo(placeName.withoutParts(locationWords));
    }

    /** 틀릴 수 있는 위치 단서였다면, 그 안에서 못 찾았을 때 밖의 후보도 이름으로 고른다. */
    Optional<Place> findOutsideArea(List<Place> candidates) {
        if (!area.allowsOutside()) {
            return Optional.empty();
        }
        return findByName(candidates, true);
    }

    private List<Place> inArea(List<Place> candidates) {
        return candidates.stream()
                .filter(area::contains)
                .toList();
    }

    private boolean isAtSameSpot(Place place) {
        return area.centers().stream()
                .anyMatch(center ->
                        SearchArea.distanceMeters(center, place.profile().coordinate()) <= SearchArea.SAME_SPOT_METERS);
    }

    private Optional<Place> findByName(List<Place> candidates, boolean isRegionUnconfirmed) {
        List<Place> sameBranch = candidates.stream()
                .filter(place -> !isOnlyRegionName(place) && !isOtherBranch(place) && !isUnconfirmedBranch(place))
                .toList();
        List<Place> inRegion = sameBranch.stream()
                .filter(this::isInRegion)
                .toList();
        if (isRegionUnconfirmed && hasOnlyScatteredBranches(sameBranch)) {
            return Optional.empty();
        }
        return findMainBranch(sameBranch)
                .or(() -> findFirst(sameBranch, ComparableName::isSameNameAs))
                .or(() -> findFirst(inRegion, ComparableName::isNearNameOf));
    }

    // "가게 강남점", "가게 강동점"처럼 지점만 여럿 나오면 어느 도시의 매장인지 고를 근거가 없다.
    private boolean hasOnlyScatteredBranches(List<Place> candidates) {
        List<Place> sameName = distinct(candidates, place -> matches(place, ComparableName::isSameNameAs));
        return !originalName.hasBranch()
                && sameName.size() > 1
                && sameName.stream().allMatch(place -> nameOf(place).hasBranch())
                && findMainBranch(sameName).isEmpty();
    }

    private Optional<Place> findMainBranch(List<Place> candidates) {
        if (originalName.hasBranch()) {
            return Optional.empty();
        }
        return findFirst(candidates, (hintName, placeName) -> placeName.isMainBranchOf(hintName));
    }

    private Optional<Place> findFirst(List<Place> places, NameRule rule) {
        return places.stream()
                .filter(place -> matches(place, rule))
                .findFirst();
    }

    private boolean matches(Place place, NameRule rule) {
        return names.stream()
                .anyMatch(name -> rule.matches(name, nameOf(place)));
    }

    private boolean isIn(List<BuildingAddress> expected, Place place) {
        return expected.stream()
                .anyMatch(building -> addressesOf(place).stream().anyMatch(building::isAt));
    }

    private boolean isInRegion(Place place) {
        String addresses = String.join(" ", addressesOf(place));
        return hint.locationHints().stream()
                .map(LocationHint::value)
                .map(BuildingAddress::regionNames)
                .anyMatch(regions -> !regions.isEmpty() && regions.stream().allMatch(addresses::contains));
    }

    private List<String> addressesOf(Place place) {
        Address address = place.profile().address();
        return Stream.concat(Stream.of(address.landLotAddress()), Stream.ofNullable(address.roadAddress()))
                .toList();
    }

    // "정자역 도희정"으로 찾으면 지하철역인 "정자역"도 나온다. 단서의 이름이 그 지역 자체일 때만 가게로 본다.
    private boolean isOnlyRegionName(Place place) {
        String placeName = nameOf(place).normalized();
        return names.stream().noneMatch(name -> name.normalized().equals(placeName))
                && regionValues().stream()
                        .map(region -> new ComparableName(region).normalized())
                        .anyMatch(placeName::equals);
    }

    private List<String> regionValues() {
        return hint.locationHints().stream()
                .filter(location -> location.type() == Type.REGION)
                .map(LocationHint::value)
                .toList();
    }

    // 단서에 적힌 지점과 다르거나, 캡션 주소와 다른 건물에 있는 지점이면 같은 브랜드의 다른 지점이다.
    private boolean isOtherBranch(Place place) {
        ComparableName placeName = nameOf(place);
        if (names.stream().anyMatch(name -> originalName.hasDifferentBranchFrom(placeName, name))) {
            return true;
        }
        return !captionBuildings.isEmpty()
                && !isIn(captionBuildings, place)
                && placeName.hasBranchAfter(originalName);
    }

    // "가게 안양점"을 지점이 적히지 않은 "가게"와 맞춘 경우다. 이름만으로는 다른 도시의 가게일 수 있어 지역까지 맞아야 받는다.
    private boolean isUnconfirmedBranch(Place place) {
        return originalName.hasBranch()
                && !nameOf(place).hasBranchAfter(originalName.withoutBranch())
                && !isInRegion(place);
    }

    // Google은 「더클라임 연남점, THECLIMB Yeonnam, Seoul」처럼 쉼표 뒤에 영문 이름을 붙이기도 해서, 첫 쉼표 앞 이름만 견준다.
    private ComparableName nameOf(Place place) {
        return new ComparableName(place.profile().name().value().split(",", -1)[0]);
    }

    @FunctionalInterface
    private interface NameRule {

        boolean matches(ComparableName hintName, ComparableName placeName);
    }
}
