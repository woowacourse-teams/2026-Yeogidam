package com.yeogidam.media.extraction.infrastructure;

import com.yeogidam.place.domain.Address;
import com.yeogidam.place.domain.Coordinate;
import com.yeogidam.place.domain.Place;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * 위치 단서가 가리키는 곳. 중심 좌표에서 가깝거나 주소에 지역 이름이 있으면 그 안에 있는 장소로 본다.
 * 시나 군을 적지 않아 여러 도시에 있는 주소는 어느 곳인지 고르지 않고, 그 주소들과 같은 자리에 있는 장소만 그 안으로 본다.
 * 캡션에 적힌 위치는 사실로 보고, 영상, 이미지에서 읽거나 추론한 위치는 틀릴 수 있는 단서로만 쓴다.
 */
record SearchArea(
        Basis basis,
        String address,
        List<List<String>> regions,
        List<Coordinate> centers
) {

    // 같은 도시 안의 다른 지점(골든셋에서 4.8km 밖 지점이 붙은 일이 있었다)은 거르고 같은 동네 안에서는 넉넉한 값이다.
    static final int RADIUS_METERS = 3_000;

    // 주소 검색의 좌표와 가게 좌표가 같은 건물에서도 조금 어긋나는 만큼
    static final double SAME_SPOT_METERS = 50;

    private static final double EARTH_RADIUS_METERS = 6_371_000;

    // 카카오는 "경북", Google은 "경상북도"로 적는다
    private static final Pattern LONG_PROVINCE = Pattern.compile("(충|전|경)(?:청|라|상)(남|북)도");

    // "성수"는 "성수동1가", "일산"은 "일산동구", "광주"는 "전남광주통합특별시"로 적힌다
    private static final String MERGED_PROVINCE = "(?:전남)?";
    private static final String REGION_WORD_END =
            "(?:특별자치도|특별자치시|통합특별시|특별시|광역시|도|시|군|[동서남북중]?구|읍|면|리|동)?(?:\\d+가)?";
    private static final Pattern ADMINISTRATIVE_END = Pattern.compile("[가-힣](시|군|구|읍|면|동|리)$");

    static SearchArea unknown() {
        return new SearchArea(Basis.UNKNOWN, null, List.of(), List.of());
    }

    static SearchArea ofCaptionAddress(List<Coordinate> centers, String address) {
        return new SearchArea(Basis.CAPTION_ADDRESS, address, List.of(), centers);
    }

    static SearchArea ofCaptionRegions(List<List<String>> regions, List<Coordinate> centers) {
        return new SearchArea(Basis.CAPTION_REGION, null, regions, centers);
    }

    static SearchArea ofClue(String address, List<List<String>> regions, List<Coordinate> centers) {
        return new SearchArea(Basis.CLUE, address, regions, centers);
    }

    /** "제주 서귀포시"처럼 행정구역까지만 적힌 주소인지 본다. */
    static boolean isAdministrative(String address) {
        return ADMINISTRATIVE_END.matcher(address).find();
    }

    static double distanceMeters(Coordinate from, Coordinate to) {
        double fromLatitude = Math.toRadians(from.latitude().doubleValue());
        double toLatitude = Math.toRadians(to.latitude().doubleValue());
        double latitudeHalf = (toLatitude - fromLatitude) / 2;
        double longitudeHalf = Math.toRadians(to.longitude().subtract(from.longitude()).doubleValue()) / 2;
        double haversine = Math.pow(Math.sin(latitudeHalf), 2)
                + Math.cos(fromLatitude) * Math.cos(toLatitude) * Math.pow(Math.sin(longitudeHalf), 2);
        return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(haversine));
    }

    /** 주소에 그 지역 이름이 모두 적혀 있는지 본다. */
    static boolean hasRegionNames(List<String> addresses, List<String> names) {
        List<String> words = addresses.stream()
                .map(value -> LONG_PROVINCE.matcher(value).replaceAll("$1$2"))
                .flatMap(value -> Arrays.stream(value.split("\\s+")))
                .toList();
        return !names.isEmpty() && names.stream().allMatch(name -> isWrittenIn(words, name));
    }

    // "서구"가 "강서구"에, "세종"이 "세종대로"에 들어 있다고 같은 지역은 아니므로 낱말끼리 견준다.
    private static boolean isWrittenIn(List<String> words, String name) {
        Pattern word = Pattern.compile(MERGED_PROVINCE + Pattern.quote(name) + REGION_WORD_END);
        return words.stream()
                .anyMatch(value -> word.matcher(value).matches());
    }

    boolean contains(Place place) {
        return !isKnown() || hasRegionNameIn(place) || isNear(place);
    }

    boolean isKnown() {
        return basis != Basis.UNKNOWN;
    }

    /** 이 밖에서 찾은 가게도 받을 수 있는지 본다. */
    boolean allowsOutside() {
        return basis == Basis.CLUE;
    }

    /** 이 근처에서만 찾아야 하는지 본다. */
    boolean isOnlyNearby() {
        return basis == Basis.CAPTION_ADDRESS && !hasScatteredAddress();
    }

    /** "동산리 825"처럼 여러 도시에 있는 주소인지 본다. */
    boolean hasScatteredAddress() {
        return hasAddress() && centers.size() > 1;
    }

    boolean hasAddress() {
        return address != null;
    }

    /** 그 주소만으로 가게를 찾아볼 만한 주소. "용봉동"처럼 행정구역까지만 적힌 주소에는 가게가 너무 많다. */
    Optional<String> findSpotAddress() {
        return Optional.ofNullable(address)
                .filter(value -> !isAdministrative(value));
    }

    private boolean hasRegionNameIn(Place place) {
        Address placeAddress = place.profile().address();
        List<String> addresses = Stream.of(placeAddress.landLotAddress(), placeAddress.roadAddress())
                .filter(value -> value != null)
                .toList();
        return regions.stream()
                .anyMatch(names -> hasRegionNames(addresses, names));
    }

    private boolean isNear(Place place) {
        return centers.stream()
                .anyMatch(center -> distanceMeters(center, place.profile().coordinate()) <= radiusMeters());
    }

    private double radiusMeters() {
        if (hasScatteredAddress()) {
            return SAME_SPOT_METERS;
        }
        return RADIUS_METERS;
    }

    enum Basis {

        UNKNOWN,
        CLUE,
        CAPTION_REGION,
        CAPTION_ADDRESS
    }
}
