package com.yeogidam.media.extraction.infrastructure;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Gemini가 장소마다 만들어 준 검색어를 지도에서 찾을 순서로 정리한다.
 * 등록된 이름은 원문 상호와 같은 언어일 때가 많아 그 언어의 검색어를 먼저 찾고, 없으면 다른 언어로 찾는다.
 */
record SuggestedQueries(String originalName, List<String> values) {

    private static final int MAX_SAME_LANGUAGE = 4;
    private static final int MAX_OTHER_LANGUAGE = 3;

    private static final Pattern HANGUL = Pattern.compile("[가-힣]");
    private static final Pattern WORD_SEPARATOR = Pattern.compile("[^\\p{L}\\p{N}]+");

    /** 이미 찾아본 검색어와 낱말이 같은 검색어는 순서가 달라도 뺀다. */
    List<String> excluding(List<String> searched) {
        Set<String> seen = searched.stream()
                .map(this::sortedWords)
                .collect(Collectors.toCollection(LinkedHashSet::new));
        List<String> remaining = new ArrayList<>();
        for (String value : values) {
            if (seen.add(sortedWords(value))) {
                remaining.add(value);
            }
        }
        boolean isKorean = hasHangul(originalName);
        Stream<String> sameLanguage = remaining.stream()
                .filter(value -> hasHangul(value) == isKorean)
                .limit(MAX_SAME_LANGUAGE);
        Stream<String> otherLanguage = remaining.stream()
                .filter(value -> hasHangul(value) != isKorean)
                .limit(MAX_OTHER_LANGUAGE);
        return Stream.concat(sameLanguage, otherLanguage)
                .toList();
    }

    private boolean hasHangul(String value) {
        return HANGUL.matcher(value).find();
    }

    private String sortedWords(String value) {
        return Arrays.stream(WORD_SEPARATOR.split(value.toLowerCase(Locale.ROOT)))
                .filter(word -> !word.isEmpty())
                .sorted()
                .collect(Collectors.joining(" "));
    }
}
