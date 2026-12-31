package com.yeogidam.media.extraction.infrastructure;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 주소에서 도로명이나 지번에 건물 번호까지 붙은 부분과 그 앞의 지역 이름.
 * 시도 이름의 표기나 층, 호수가 달라도 같은 건물인지 견줄 수 있다.
 */
record BuildingAddress(String building, List<String> regions) {

    // "다산로 39길", "을지로 3가"처럼 띄어 쓴 길 이름을 붙인다
    private static final Pattern SPACED_STREET =
            Pattern.compile("(?<=[가-힣0-9](?:로|길))\\s+(?=\\d+(?:번|[가-힣])?길|\\d+가(?:\\s|$))");

    private static final Pattern BUILDING = Pattern.compile(
            "([가-힣][가-힣0-9]*(?:로|길|동|리|가))\\s*(\\d+(?:-\\d+)?)(?:번지)?(?![\\d가-힣]|-\\d)");

    // 주소마다 "부산"과 "부산광역시", "전포"와 "전포동"처럼 달리 적는 행정구역 접미사
    private static final Pattern REGION_SUFFIX =
            Pattern.compile("(?<=[가-힣]{2})(특별자치도|특별자치시|특별시|광역시|도|시|군|구|읍|면|동)$");

    static Optional<BuildingAddress> find(String address) {
        if (address == null) {
            return Optional.empty();
        }
        String joined = joinStreet(address);
        Matcher matcher = BUILDING.matcher(joined);
        if (!matcher.find()) {
            return Optional.empty();
        }
        List<String> regions = regionNames(joined.substring(0, matcher.start()));
        return Optional.of(new BuildingAddress(matcher.group(1) + " " + matcher.group(2), regions));
    }

    /** "부산광역시 전포동"을 "부산", "전포"처럼 접미사를 뗀 이름으로 나눈다. */
    static List<String> regionNames(String address) {
        return Arrays.stream(address.strip().split("[\\s,]+"))
                .filter(word -> !word.isBlank())
                .map(word -> REGION_SUFFIX.matcher(word).replaceFirst(""))
                .toList();
    }

    private static String joinStreet(String address) {
        return SPACED_STREET.matcher(address).replaceAll("");
    }

    /** 다른 도시에도 같은 길 이름이 있으므로, 적힌 지역 이름이 하나도 맞지 않으면 다른 건물로 본다. */
    boolean isAt(String address) {
        boolean sameBuilding = find(address)
                .filter(other -> other.building().equals(building))
                .isPresent();
        return sameBuilding && (regions.isEmpty() || regions.stream().anyMatch(address::contains));
    }
}
