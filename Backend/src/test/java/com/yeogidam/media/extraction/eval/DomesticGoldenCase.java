package com.yeogidam.media.extraction.eval;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 국내 골든셋(eval/golden/domestic-cases.csv)의 게시물 한 건.
 * 장소 ID는 `K:카카오ID` 또는 `G:GoogleID`로 적는다. 한 칸의 여러 값은 `;`로 나눈다.
 */
record DomesticGoldenCase(
        String caseId,
        int typeNo,
        String typeName,
        String url,
        GeminiExpectation geminiExpected,
        FinalExpectation finalExpected,
        List<String> captionNames,
        List<String> mapNames,
        List<String> expectedPlaceIds,
        List<String> acceptedPlaceIds,
        List<String> ignoredNames
) {

    private static final String VALUE_SEPARATOR = ";";

    DomesticGoldenCase {
        if (hasBlank(captionNames) || hasBlank(mapNames) || hasBlank(ignoredNames)) {
            throw new IllegalArgumentException(caseId + ": 이름 칸에 빈 값이 있습니다.");
        }
        if (finalExpected == FinalExpectation.PLACES && isPlaceAnswerBroken(captionNames, mapNames, expectedPlaceIds)) {
            throw new IllegalArgumentException(caseId + ": 장소를 붙이는 게시물은 이름, 지도 등록명, 장소 ID의 개수가 같아야 합니다.");
        }
        if (finalExpected != FinalExpectation.PLACES && !expectedPlaceIds.isEmpty()) {
            throw new IllegalArgumentException(caseId + ": 장소를 붙이지 않는 게시물에는 정답 장소 ID를 적지 않습니다.");
        }
        if (finalExpected == FinalExpectation.NO_PLACE && geminiExpected != GeminiExpectation.NO_HINT) {
            throw new IllegalArgumentException(caseId + ": 붙이지 않는 게시물의 Gemini 단계 정답은 단서 0개여야 합니다.");
        }
    }

    static List<DomesticGoldenCase> readAll(Path file) throws IOException {
        List<String> lines = Files.readAllLines(file);
        List<String> header = OverseasGoldenSetEvalTest.parseCsvLine(lines.getFirst());
        List<DomesticGoldenCase> cases = new ArrayList<>();
        for (String line : lines.subList(1, lines.size())) {
            if (line.isBlank()) {
                continue;
            }
            cases.add(from(columnsOf(header, OverseasGoldenSetEvalTest.parseCsvLine(line))));
        }
        return cases;
    }

    private static Map<String, String> columnsOf(List<String> header, List<String> row) {
        if (header.size() != row.size()) {
            throw new IllegalArgumentException("국내 골든셋의 칸 수가 머리글과 다릅니다: " + row);
        }
        Map<String, String> columns = new LinkedHashMap<>();
        for (int index = 0; index < header.size(); index++) {
            columns.put(header.get(index), row.get(index));
        }
        return columns;
    }

    private static DomesticGoldenCase from(Map<String, String> columns) {
        return new DomesticGoldenCase(
                columns.get("case_id"),
                Integer.parseInt(columns.get("type_no")),
                columns.get("type_name"),
                columns.get("url"),
                GeminiExpectation.valueOf(columns.get("gemini_expected")),
                FinalExpectation.valueOf(columns.get("final_expected")),
                split(columns.get("caption_names")),
                split(columns.get("map_names")),
                split(columns.get("expected_place_ids")),
                split(columns.get("accepted_place_ids")),
                split(columns.get("ignored_names")));
    }

    private static List<String> split(String value) {
        if (value == null || value.isBlank()) {
            return List.of();
        }
        return List.of(value.split(VALUE_SEPARATOR));
    }

    private static boolean hasBlank(List<String> names) {
        return names.stream()
                .anyMatch(String::isBlank);
    }

    private static boolean isPlaceAnswerBroken(
            List<String> captionNames,
            List<String> mapNames,
            List<String> placeIds
    ) {
        return placeIds.isEmpty() || captionNames.size() != placeIds.size() || mapNames.size() != placeIds.size();
    }

    boolean isTypeOf(int number) {
        return typeNo == number;
    }

    /** 원래 지도에 없는 곳은 Gemini가 무엇을 뽑든 최종 결과만 보므로 이름을 채점하지 않는다. */
    boolean isNameScored() {
        return finalExpected != FinalExpectation.VENUE_OR_NONE;
    }

    boolean expectsNoHint() {
        return geminiExpected == GeminiExpectation.NO_HINT;
    }

    /** 원래 지도에 없는 곳은 안 붙거나 열린 곳만 붙으면 통과하고, 그 밖에는 붙은 장소가 정답과 같아야 통과한다. */
    boolean isFinalSatisfiedBy(Collection<String> predictedPlaceIds) {
        Set<String> predicted = new LinkedHashSet<>(predictedPlaceIds);
        if (finalExpected == FinalExpectation.VENUE_OR_NONE) {
            return acceptedPlaceIds.containsAll(predicted);
        }
        return predicted.equals(new LinkedHashSet<>(expectedPlaceIds));
    }

    /** 정답 장소 한 곳을 가리키는 이름들. 캡션 표기와 지도 등록명 중 어느 쪽과 같아도 맞힌 것으로 본다. */
    List<String> namesOf(int placeIndex) {
        return List.of(captionNames.get(placeIndex), mapNames.get(placeIndex));
    }

    /** Gemini 단계에서 뽑아야 하는 장소의 수. 장소를 붙이지 않는 게시물은 0이다. */
    int namedPlaceCount() {
        if (finalExpected != FinalExpectation.PLACES) {
            return 0;
        }
        return captionNames.size();
    }

    enum GeminiExpectation {
        HINTS,
        NO_HINT
    }

    enum FinalExpectation {
        PLACES,
        NO_PLACE,
        VENUE_OR_NONE
    }
}
