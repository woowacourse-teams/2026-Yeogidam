package com.yeogidam.media.extraction.infrastructure;

import com.yeogidam.media.extraction.domain.LocationHint;
import com.yeogidam.media.extraction.domain.LocationHint.Basis;
import com.yeogidam.media.extraction.domain.LocationHint.Type;
import com.yeogidam.media.extraction.domain.PlaceSearchHint;
import com.yeogidam.media.extraction.infrastructure.KakaoLocalClient.KakaoAddress;
import com.yeogidam.place.domain.Coordinate;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * 위치 단서를 카카오에서 찾아 실제로 어디인지 알아낸다.
 * 행정구역과 도로명, 지번 주소는 주소 검색으로, "밤리단길"이나 "광명역어반브릭스"처럼 주소가 아닌 이름은 키워드 검색으로 찾는다.
 */
@Component
@RequiredArgsConstructor
public class SearchAreaFinder {

    // 주소 뒤에 붙은 층, 호수, 건물명 때문에 주소 검색이 비면 끝 낱말을 하나씩 떼고 다시 찾는 최대 횟수
    private static final int ADDRESS_TRIM_ATTEMPTS = 3;

    // 키워드로 찾은 앞의 몇 곳이 서로 가까울 때만 한 곳을 가리키는 이름으로 본다. "홍대"나 "서촌"은 전국에 흩어져 나온다.
    private static final int LANDMARK_SAMPLE_SIZE = 3;

    // 영상, 이미지, 추론 주소는 Gemini가 틀리게 적거나 동 이름이 겹치는 다른 구로 좌표가 잡히는 일이 있다(골든셋 C005).
    private static final List<Basis> CLUE_BASES = List.of(Basis.VIDEO, Basis.IMAGE, Basis.INFERRED);

    private static final Pattern FLOOR_AND_ROOM = Pattern.compile("(?:\\s+(?:지하|지상|[Bb])?\\s*\\d+\\s*(?:층|호)?)+$");

    private final KakaoLocalClient client;

    SearchArea find(PlaceSearchHint hint) {
        List<LocationHint> locations = hint.locationHints();
        Optional<Located> captionAddress = findLocated(locations, Basis.CAPTION);
        if (captionAddress.filter(Located::isSpot).isPresent()) {
            Located located = captionAddress.get();
            return SearchArea.ofCaptionAddress(located.centers(), located.name());
        }
        // "제주 서귀포시"까지만 알아낸 주소는 한 지점이 아니라 지역으로 본다. 시 한가운데의 3km 안만 보면 맞는 가게를 버린다.
        List<Region> regions = Stream.concat(
                        captionAddress.map(this::toCaptionRegion).stream(),
                        locations.stream()
                                .filter(location -> location.type() == Type.REGION)
                                .map(location -> locateRegion(location, locations)))
                .toList();
        List<Region> captionRegions = regions.stream()
                .filter(region -> region.basis() == Basis.CAPTION)
                .toList();
        // 캡션의 지역 가운데 하나라도 어디인지 확실하지 않으면, 아는 지역만으로 다른 곳의 가게를 버리지 않는다.
        if (!captionRegions.isEmpty() && captionRegions.stream().allMatch(Region::isCertain)) {
            return SearchArea.ofCaptionRegions(namesOf(captionRegions), centersOf(captionRegions));
        }
        return findByClues(locations, regions);
    }

    private SearchArea findByClues(List<LocationHint> locations, List<Region> regions) {
        List<List<String>> names = namesOf(regions);
        Optional<Located> address = CLUE_BASES.stream()
                .map(basis -> findLocated(locations, basis))
                .flatMap(Optional::stream)
                .findFirst();
        if (address.isPresent()) {
            return SearchArea.ofClue(address.get().name(), names, address.get().centers());
        }
        List<Coordinate> centers = centersOf(regions);
        if (centers.isEmpty()) {
            return SearchArea.unknown();
        }
        return SearchArea.ofClue(null, names, centers);
    }

    private Region toCaptionRegion(Located located) {
        return new Region(
                Basis.CAPTION,
                List.of(BuildingAddress.regionNames(located.name())),
                located.centers().stream().findFirst(),
                true);
    }

    private List<List<String>> namesOf(List<Region> regions) {
        return regions.stream()
                .flatMap(region -> region.names().stream())
                .toList();
    }

    private List<Coordinate> centersOf(List<Region> regions) {
        return regions.stream()
                .flatMap(region -> region.center().stream())
                .distinct()
                .toList();
    }

    private Optional<Located> findLocated(List<LocationHint> locations, Basis basis) {
        List<List<String>> captionRegions = locations.stream()
                .filter(location -> location.type() == Type.REGION && location.basis() == Basis.CAPTION)
                .map(location -> BuildingAddress.regionNames(location.value()))
                .toList();
        return locations.stream()
                .filter(location -> location.type() == Type.ADDRESS && location.basis() == basis)
                .map(location -> location.value().strip())
                .map(address -> locateAddress(address, captionRegions))
                .flatMap(Optional::stream)
                .findFirst();
    }

    private Optional<Located> locateAddress(String address, List<List<String>> captionRegions) {
        Optional<Located> found = findByAddress(address, captionRegions);
        if (found.filter(Located::isSpot).isPresent()) {
            return found;
        }
        // "경기 광명시 광명역어반브릭스"는 끝 낱말을 떼면 광명시까지만 남는다. 건물 이름으로 먼저 찾아본다.
        return findByBuildingName(address)
                .or(() -> found);
    }

    private Optional<Located> findByAddress(String address, List<List<String>> captionRegions) {
        String query = address;
        for (int attempt = 0; attempt <= ADDRESS_TRIM_ATTEMPTS && !query.isBlank(); attempt++) {
            List<KakaoAddress> found = client.findAddresses(query);
            if (!found.isEmpty()) {
                return Optional.of(toLocated(query, narrow(found, captionRegions)));
            }
            query = withoutLastWord(query);
        }
        return Optional.empty();
    }

    // "동산리 825"는 전국 12곳에 있다. 캡션에 적힌 지역이 있으면 그 지역의 주소만 남긴다.
    private List<KakaoAddress> narrow(List<KakaoAddress> found, List<List<String>> captionRegions) {
        List<KakaoAddress> inRegion = found.stream()
                .filter(address -> captionRegions.stream()
                        .anyMatch(names -> SearchArea.hasRegionNames(List.of(address.name()), names)))
                .toList();
        if (inRegion.isEmpty()) {
            return found;
        }
        return inRegion;
    }

    private Located toLocated(String query, List<KakaoAddress> addresses) {
        KakaoAddress first = addresses.getFirst();
        boolean isSpot = !SearchArea.isAdministrative(first.name());
        List<Coordinate> centers = addresses.stream()
                .map(KakaoAddress::coordinate)
                .distinct()
                .toList();
        if (!isSpot || isGathered(centers)) {
            return new Located(first.name(), List.of(first.coordinate()), isSpot);
        }
        return new Located(query, centers, true);
    }

    private Optional<Located> findByBuildingName(String address) {
        if (SearchArea.isAdministrative(address)) {
            return Optional.empty();
        }
        // 주소 문구 전체로 찾은 결과는 한 건뿐이어도 그 건물의 가게다. "광명역Ak어반브릭스 2층 249호"는 그 호수의 가게만 나온다.
        return Stream.of(address, FLOOR_AND_ROOM.matcher(address).replaceFirst(""))
                .distinct()
                .map(name -> findGathered(name)
                        .stream()
                        .findFirst()
                        .map(center -> new Located(name, List.of(center), true)))
                .flatMap(Optional::stream)
                .findFirst();
    }

    private String withoutLastWord(String query) {
        int lastSpace = query.lastIndexOf(' ');
        if (lastSpace < 0) {
            return "";
        }
        return query.substring(0, lastSpace).strip();
    }

    private Region locateRegion(LocationHint location, List<LocationHint> locations) {
        String value = location.value().strip();
        List<String> written = BuildingAddress.regionNames(value);
        List<KakaoAddress> found = client.findAddresses(value);
        if (found.isEmpty()) {
            return locateLandmark(location, written);
        }
        Located located = toLocated(value, found);
        if (!located.isScattered()) {
            return toCertainRegion(location, written, located);
        }
        // "동성로"는 강진, 경주, 대구에 모두 있다. 키워드로 찾아도 부산의 동성로가 먼저 나와, 함께 적힌 도시가 없으면 어디인지 정할 수 없다.
        return locateInOtherRegions(value, locations)
                .map(narrowed -> toCertainRegion(location, BuildingAddress.regionNames(narrowed.name()), narrowed))
                .orElseGet(() -> new Region(location.basis(), List.of(written), Optional.empty(), false));
    }

    // 주소 검색은 앞의 30건만 주어 대구의 동성로가 빠지므로, 받은 결과를 거르지 않고 "대구 동성로"로 다시 찾는다.
    private Optional<Located> locateInOtherRegions(String value, List<LocationHint> locations) {
        return locations.stream()
                .filter(location -> location.type() == Type.REGION && location.basis() == Basis.CAPTION)
                .map(location -> location.value().strip())
                .filter(region -> !region.equals(value))
                .map(region -> client.findAddresses(region + " " + value))
                .filter(found -> !found.isEmpty())
                .map(found -> toLocated(value, found))
                .filter(located -> !located.isScattered())
                .findFirst();
    }

    private Region toCertainRegion(LocationHint location, List<String> written, Located located) {
        return new Region(
                location.basis(),
                List.of(written, BuildingAddress.regionNames(located.name())),
                located.centers().stream().findFirst(),
                true);
    }

    // "서울 근교"로 찾은 가게 한두 곳은 그 지역을 가리킨다고 보기 어렵다. 먼저 찾아보는 데만 쓴다.
    private Region locateLandmark(LocationHint location, List<String> written) {
        List<Coordinate> gathered = findGathered(location.value().strip());
        return new Region(
                location.basis(),
                List.of(written),
                gathered.stream().findFirst(),
                gathered.size() == LANDMARK_SAMPLE_SIZE);
    }

    private List<Coordinate> findGathered(String name) {
        List<Coordinate> found = client.searchPlaces(name, LANDMARK_SAMPLE_SIZE).stream()
                .map(place -> place.profile().coordinate())
                .toList();
        if (!isGathered(found)) {
            return List.of();
        }
        return found;
    }

    private boolean isGathered(List<Coordinate> coordinates) {
        return coordinates.stream()
                .allMatch(other -> SearchArea.distanceMeters(coordinates.getFirst(), other) <= SearchArea.RADIUS_METERS);
    }

    private record Located(String name, List<Coordinate> centers, boolean isSpot) {

        boolean isScattered() {
            return centers.size() > 1;
        }
    }

    private record Region(Basis basis, List<List<String>> names, Optional<Coordinate> center, boolean isCertain) {
    }
}
