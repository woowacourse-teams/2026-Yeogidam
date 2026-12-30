package com.yeogidam.media.extraction.infrastructure;

import com.yeogidam.media.extraction.domain.LocationHint;
import com.yeogidam.media.extraction.domain.LocationHint.Basis;
import com.yeogidam.media.extraction.domain.LocationHint.Type;
import com.yeogidam.media.extraction.domain.PlaceSearchHint;
import com.yeogidam.media.extraction.service.DomesticPlaceSearcher;
import com.yeogidam.place.domain.Coordinate;
import com.yeogidam.place.domain.Place;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

/**
 * 원문 nameInCaption으로 먼저 검색하고, 맞는 가게가 없으면 searchNames(같은 장소의 다른 이름), 원문을 줄인 이름 순으로 검색한다.
 * 위치 단서가 가리키는 곳(SearchArea)을 먼저 알아 두고, DomesticPlaceMatcher로 이름과 위치를 확인해 단서가 말하는 가게만 붙인다.
 * 캡션 주소를 알면 그 근처에서만 찾는다. 그 주소가 여러 도시에 있으면 근처 대신 이름으로 찾아 주소가 같은 가게를 고른다. 그 밖에는 이름마다 주소 근처, '이름 + 지역', 지역 근처, 이름만 순으로 찾는다.
 * 그래도 없으면 Gemini가 이름에 지역이나 주소를 붙여 만든 검색어(searchQueries)로 찾는다.
 * 이름으로 못 찾으면 주소만으로 찾아 이름이 비슷한 가게를 고른다.
 * 영상, 이미지에서 읽거나 추론한 위치는 틀릴 수 있어, 모든 검색에서 그 안의 가게가 없으면 모아 둔 결과에서 밖의 가게도 받는다.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class KakaoDomesticPlaceSearcher implements DomesticPlaceSearcher {

    // 이름마다 카카오를 다시 부르므로 Gemini가 준 이름은 앞의 3개만 찾는다
    private static final int MAX_SEARCH_NAMES = 3;
    // 지역이 여럿이면 이름마다 근처 검색이 지역 수만큼 늘어나므로 앞의 2곳만 찾는다
    private static final int MAX_NEARBY_CENTERS = 2;
    private static final Pattern NAME_SEPARATOR = Pattern.compile("[|&+/(]");

    private static final List<Basis> ADDRESS_BASES = List.of(
            Basis.CAPTION, Basis.VIDEO, Basis.IMAGE, Basis.INFERRED);
    private static final List<Basis> REGION_BASES = List.of(
            Basis.VIDEO, Basis.IMAGE, Basis.INFERRED, Basis.CAPTION);

    private static final Pattern LOCAL_REGION =
            Pattern.compile("(?<!\\S)([가-힣0-9]+(?:읍|면|동))(?=\\s|$)");

    private static final Pattern ADMINISTRATIVE_REGION =
            Pattern.compile("(?<!\\S)([가-힣]+(?:구|군|시))(?=\\s|$)");

    private final KakaoLocalClient client;
    private final SearchAreaFinder areaFinder;

    @Override
    public List<Place> search(PlaceSearchHint hint) {
        SearchArea area = areaFinder.find(hint);
        DomesticPlaceMatcher matcher = new DomesticPlaceMatcher(hint, area);
        List<List<Place>> searched = new ArrayList<>();
        for (Supplier<List<Place>> search : searches(hint, area)) {
            searched.add(search.get());
            // 지점이 여럿인 브랜드인지는 앞선 검색 결과까지 함께 봐야 안다
            Optional<Place> matched = matcher.findMatch(allOf(searched));
            if (matched.isPresent()) {
                return List.of(matched.get());
            }
        }
        return matcher.findByShortName(allOf(searched))
                .or(() -> searchAtAddress(area, matcher))
                .or(() -> firstOutsideArea(searched, matcher))
                .map(List::of)
                .orElseGet(() -> nothingMatched(hint, searched));
    }

    // 앞의 검색에서 찾으면 뒤의 검색은 부르지 않도록 부를 순서만 정해 둔다.
    private List<Supplier<List<Place>>> searches(PlaceSearchHint hint, SearchArea area) {
        List<String> names = getSearchNames(hint);
        Stream<Supplier<List<Place>>> byNames = names.stream()
                .flatMap(name -> searchesByName(name, hint.locationHints(), area));
        Stream<Supplier<List<Place>>> bySuggestedQueries = suggestedQueries(hint, names, area).stream()
                .map(query -> () -> client.searchPlaces(query));
        return Stream.concat(byNames, bySuggestedQueries)
                .toList();
    }

    private List<String> suggestedQueries(PlaceSearchHint hint, List<String> names, SearchArea area) {
        SuggestedQueries queries = new SuggestedQueries(hint.nameInCaption(), hint.searchQueries());
        if (area.isOnlyNearby()) {
            // 이름은 주소 근처에서만 찾았으므로 이미 찾아본 검색어가 없다. 근처 밖의 결과는 DomesticPlaceMatcher가 버린다.
            return queries.excluding(List.of());
        }
        return queries.excluding(names.stream()
                .flatMap(name -> searchQueries(name, hint.locationHints()).stream())
                .toList());
    }

    private Stream<Supplier<List<Place>>> searchesByName(
            String name,
            List<LocationHint> locationHints,
            SearchArea area
    ) {
        Stream<Supplier<List<Place>>> nearby = nearbyCenters(area).stream()
                .limit(MAX_NEARBY_CENTERS)
                .map(center -> () -> searchNear(name, center));
        if (area.isOnlyNearby()) {
            // 캡션에 적힌 주소는 사실이라 그 근처만 믿는다. 근처에 없는 가게를 지역이나 이름만으로 찾으면 다른 지점이 붙는다.
            return nearby;
        }
        List<String> queries = searchQueries(name, locationHints);
        Stream<Supplier<List<Place>>> byRegion = queries.stream()
                .limit(queries.size() - 1L)
                .map(query -> () -> client.searchPlaces(query));
        Stream<Supplier<List<Place>>> byName = Stream.of(() -> client.searchPlaces(name));
        if (area.hasAddress()) {
            return Stream.of(nearby, byRegion, byName).flatMap(Function.identity());
        }
        return Stream.of(byRegion, nearby, byName).flatMap(Function.identity());
    }

    // 주소가 여러 도시에 있으면 앞의 몇 곳만 찾아봐야 엉뚱한 도시일 때가 많다
    private List<Coordinate> nearbyCenters(SearchArea area) {
        if (area.hasScatteredAddress()) {
            return List.of();
        }
        return area.centers();
    }

    private List<Place> searchNear(String name, Coordinate center) {
        return client.searchPlacesNear(name, center, SearchArea.RADIUS_METERS);
    }

    // 캡션의 이름이 등록된 이름과 많이 다르면 이름으로는 나오지 않는다. 같은 주소의 가게를 모두 보고 이름이 비슷한 곳을 찾는다.
    private Optional<Place> searchAtAddress(SearchArea area, DomesticPlaceMatcher matcher) {
        return area.findSpotAddress()
                .map(client::searchPlaces)
                .flatMap(matcher::findAtAddress);
    }

    private List<Place> allOf(List<List<Place>> searched) {
        return searched.stream()
                .flatMap(List::stream)
                .toList();
    }

    private Optional<Place> firstOutsideArea(List<List<Place>> searched, DomesticPlaceMatcher matcher) {
        return searched.stream()
                .map(matcher::findOutsideArea)
                .flatMap(Optional::stream)
                .findFirst();
    }

    private List<Place> nothingMatched(PlaceSearchHint hint, List<List<Place>> searched) {
        searched.stream()
                .filter(candidates -> !candidates.isEmpty())
                .findFirst()
                .ifPresent(candidates -> log.info("카카오 검색 결과에 이름과 위치가 맞는 장소가 없습니다. 단서={}, 첫 결과={}",
                        hint.nameInCaption(), candidates.getFirst().profile().name().value()));
        return List.of();
    }

    private List<String> searchQueries(String searchName, List<LocationHint> locationHints) {
        List<String> queries = new ArrayList<>();
        for (String region : regionCandidates(locationHints)) {
            queries.add(searchQuery(searchName, region));
        }

        // 모든 지역 검색에 실패하면 마지막으로 장소명만 검색
        queries.add(searchName);

        return queries.stream()
                .distinct()
                .toList();
    }

    private List<String> getSearchNames(PlaceSearchHint hint) {
        List<String> names = new ArrayList<>();
        names.add(hint.nameInCaption().strip());
        hint.searchNames().stream()
                .limit(MAX_SEARCH_NAMES)
                .forEach(names::add);
        names.add(shortenedName(hint.nameInCaption()));
        return names.stream()
                .filter(name -> !name.isBlank())
                .distinct()
                .toList();
    }

    // 카카오는 지점 이름이나 "&", "|" 뒤의 이름이 등록된 이름과 다르면 0건을 준다. 그 부분을 떼고 찾고, 맞는 가게인지는 원문 이름으로 확인한다.
    private String shortenedName(String name) {
        String withoutBranch = new ComparableName(name).withoutBranch().original();
        return NAME_SEPARATOR.split(withoutBranch, -1)[0].strip();
    }

    private List<String> regionCandidates(List<LocationHint> locationHints) {
        // 주소에서 지역을 얻을 수 있으면 그 지역을 우선 검색한다.
        String addressRegion = ADDRESS_BASES.stream()
                .map(basis -> addressRegion(locationHints, basis))
                .filter(Objects::nonNull)
                .findFirst()
                .orElse(null);
        if (addressRegion != null) {
            return List.of(addressRegion);
        }

        // 주소가 없거나 지역을 추출할 수 없을 때 Gemini의 지역 힌트를 사용한다.
        return REGION_BASES.stream()
                .map(basis -> regionCandidate(locationHints, basis))
                .filter(Objects::nonNull)
                .findFirst()
                .stream()
                .toList();
    }

    private String searchQuery(String searchName, String region) {
        if (normalize(searchName).contains(normalize(region))) {
            return searchName;
        }

        return searchName + " " + region;
    }

    private String regionCandidate(
            List<LocationHint> locationHints,
            Basis basis
    ) {
        return locationHints.stream()
                .filter(location ->
                        location.type() == Type.REGION
                                && location.basis() == basis
                )
                .map(LocationHint::value)
                .filter(value -> value != null && !value.isBlank())
                .findFirst()
                .orElse(null);
    }

    private String addressRegion(List<LocationHint> locationHints, Basis basis) {
        return locationHints.stream()
                .filter(location -> location.type() == Type.ADDRESS && location.basis() == basis)
                .map(location -> regionFromAddress(location.value()))
                .filter(region -> region != null && !region.isBlank())
                .findFirst()
                .orElse(null);
    }

    private String regionFromAddress(String address) {
        String localRegion = localRegion(address);
        if (localRegion != null) {
            return localRegion;
        }
        return administrativeRegion(address);
    }

    private String localRegion(String value) {
        Matcher matcher = LOCAL_REGION.matcher(value);
        String region = null;
        while (matcher.find()) {
            region = matcher.group(1);
        }
        return region;
    }

    private String administrativeRegion(String value) {
        Matcher matcher = ADMINISTRATIVE_REGION.matcher(value);

        String city = null;
        String district = null;

        while (matcher.find()) {
            String region = matcher.group(1);
            if (region.endsWith("구") || region.endsWith("군")) {
                district = region;
            } else {
                city = region;
            }
        }
        return district == null ? city : district;
    }

    private String normalize(String value) {
        return GooglePlaceCandidateFinder.normalize(value);
    }
}
