package com.yeogidam.media.extraction.domain;

import com.yeogidam.place.domain.CountryCode;
import java.util.List;
import java.util.Objects;

/**
 * 캡션에서 언급한 한 장소와 검색에 도움이 되는 단서.
 * nameInCaption은 원문 그대로의 이름이고, searchNames는 같은 장소의 다른 이름이다.
 * searchQueries는 이름에 지역이나 주소를 붙여 지도에 그대로 넣는 검색어다. 찾는 데만 쓰고, 찾은 장소의 이름과 견주지 않는다.
 * countryCode는 장소가 있는 나라의 ISO 3166-1 alpha-2 코드다. 모르면 null이고, null과 KR은 국내 장소로 보고 카카오에서 찾는다.
 * evidences는 이 장소를 소개한다고 판단한 원문 문구다. 잘못 뽑은 이유를 살피는 데만 쓰고 장소를 거르지는 않는다.
 */
public record PlaceSearchHint(
        String nameInCaption,
        List<String> searchNames,
        List<String> searchQueries,
        List<String> accountHints,
        List<LocationHint> locationHints,
        String countryCode,
        List<PlaceEvidence> evidences
) {
    public PlaceSearchHint {
        validateName(nameInCaption, "캡션 장소명");
        searchNames = copyTexts(searchNames);
        searchQueries = copyTexts(searchQueries);
        accountHints = copyRequired(accountHints, "계정 단서");
        locationHints = copyRequired(locationHints, "위치 단서");
        countryCode = normalizeCountryCode(countryCode);
        evidences = copyOrEmpty(evidences);
    }

    public PlaceSearchHint(
            String nameInCaption,
            List<String> searchNames,
            List<String> accountHints,
            List<LocationHint> locationHints,
            String countryCode
    ) {
        this(nameInCaption, searchNames, List.of(), accountHints, locationHints, countryCode, List.of());
    }

    public boolean isDomestic() {
        return countryCode == null || CountryCode.KOREA.value().equals(countryCode);
    }

    private static void validateName(String value, String label) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(label + "은 필수입니다.");
        }
    }

    private static <T> List<T> copyRequired(List<T> values, String label) {
        if (values == null) {
            throw new IllegalArgumentException(label + " 목록은 필수입니다.");
        }
        return List.copyOf(values);
    }

    private static List<String> copyTexts(List<String> values) {
        if (values == null) {
            return List.of();
        }
        return values.stream()
                .filter(value -> value != null && !value.isBlank())
                .map(String::strip)
                .distinct()
                .toList();
    }

    private static List<PlaceEvidence> copyOrEmpty(List<PlaceEvidence> values) {
        if (values == null) {
            return List.of();
        }
        return values.stream()
                .filter(Objects::nonNull)
                .toList();
    }

    // Gemini가 "Japan"이나 "KO"처럼 ISO 국가 코드가 아닌 값을 주면 나라를 모르는 것으로 둬서 지금처럼 카카오에서 찾는다.
    private static String normalizeCountryCode(String value) {
        return CountryCode.parse(value)
                .map(CountryCode::value)
                .orElse(null);
    }
}
