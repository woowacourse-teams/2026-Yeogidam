package com.yeogidam.media.extraction.eval;

import com.yeogidam.media.extraction.domain.PlaceSearchHint;
import com.yeogidam.media.extraction.eval.EvalPipeline.PipelineRun;
import com.yeogidam.place.domain.MapProvider;
import com.yeogidam.place.domain.Place;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.IntStream;

/**
 * 게시물 한 건의 실행 결과를 정답과 견줘 점수 두 가지를 낸다.
 * Gemini 단계 점수는 뽑은 이름을, 최종 점수는 붙은 장소를 본다. 전체 실행 한 번의 결과로 둘 다 채점한다.
 * 장소 ID는 지도 제공자까지 같아야 맞다. 카카오가 정답인 가게를 Google이 붙이면 최종에서 틀린 것으로 센다.
 */
record DomesticCaseScore(
        DomesticGoldenCase goldenCase,
        List<ExtractedName> extractedNames,
        List<String> predictedPlaceIds,
        String failure
) {

    private static final Map<MapProvider, String> PROVIDER_PREFIXES = Map.of(
            MapProvider.KAKAO, "K:",
            MapProvider.GOOGLE, "G:");

    static DomesticCaseScore of(
            DomesticGoldenCase goldenCase,
            List<String> extractedNames,
            List<String> predictedPlaceIds
    ) {
        List<ExtractedName> names = extractedNames.stream()
                .map(name -> new ExtractedName(name, null))
                .toList();
        return new DomesticCaseScore(goldenCase, names, List.copyOf(predictedPlaceIds), null);
    }

    /** 운영 흐름으로 돌린 결과를 채점 입력으로 바꾼다. 장소 ID 앞에 지도 제공자를 붙여 정답 표기와 맞춘다. */
    static DomesticCaseScore from(DomesticGoldenCase goldenCase, PipelineRun run) {
        if (run.isFailed()) {
            return failed(goldenCase, run.stage());
        }
        List<ExtractedName> names = run.hints().stream()
                .map(hint -> new ExtractedName(hint.nameInCaption(), firstSearchNameOf(hint)))
                .toList();
        List<String> placeIds = run.places().stream()
                .map(DomesticCaseScore::prefixedIdOf)
                .toList();
        return new DomesticCaseScore(goldenCase, names, placeIds, null);
    }

    // 검색어 여러 개 가운데 아무거나 맞아도 통과시키면 기준 점수보다 후해지므로, 가장 그럴듯한 첫 검색어만 본다
    private static String firstSearchNameOf(PlaceSearchHint hint) {
        return hint.searchNames().stream()
                .findFirst()
                .orElse(null);
    }

    static DomesticCaseScore failed(DomesticGoldenCase goldenCase, String failure) {
        return new DomesticCaseScore(goldenCase, List.of(), List.of(), failure);
    }

    private static String prefixedIdOf(Place place) {
        return PROVIDER_PREFIXES.get(place.externalSource().mapProvider()) + place.externalSource().placeId();
    }

    GeminiVerdict geminiVerdict() {
        if (!goldenCase.isNameScored()) {
            return GeminiVerdict.NOT_SCORED;
        }
        if (isFailed()) {
            return GeminiVerdict.FAIL;
        }
        if (goldenCase.expectsNoHint()) {
            return verdictOfNoHint();
        }
        return verdictOfHints();
    }

    private GeminiVerdict verdictOfNoHint() {
        if (extractedNames.isEmpty()) {
            return GeminiVerdict.PASS;
        }
        return GeminiVerdict.FAIL;
    }

    private GeminiVerdict verdictOfHints() {
        Set<Integer> exactPlaces = new LinkedHashSet<>();
        Set<Integer> sameBrandPlaces = new LinkedHashSet<>();
        for (ExtractedName extracted : extractedNames) {
            List<Integer> sameBrand = placesMatching(extracted, true);
            if (sameBrand.isEmpty() && !isIgnored(extracted)) {
                return GeminiVerdict.FAIL;
            }
            exactPlaces.addAll(placesMatching(extracted, false));
            sameBrandPlaces.addAll(sameBrand);
        }
        if (exactPlaces.size() == goldenCase.namedPlaceCount()) {
            return GeminiVerdict.PASS;
        }
        if (sameBrandPlaces.size() == goldenCase.namedPlaceCount()) {
            return GeminiVerdict.BRANCH_ONLY;
        }
        return GeminiVerdict.FAIL;
    }

    /** 이름이 가리키는 정답 장소를 모두 찾는다. 지점을 무시하면 같은 브랜드의 여러 지점이 함께 잡힌다. */
    private List<Integer> placesMatching(ExtractedName extracted, boolean ignoresBranch) {
        return IntStream.range(0, goldenCase.namedPlaceCount())
                .filter(index -> extracted.matchesAny(goldenCase.namesOf(index), ignoresBranch))
                .boxed()
                .toList();
    }

    private boolean isIgnored(ExtractedName extracted) {
        return extracted.matchesAny(goldenCase.ignoredNames(), false);
    }

    boolean isGeminiScored() {
        return geminiVerdict() != GeminiVerdict.NOT_SCORED;
    }

    boolean isGeminiPassed() {
        return geminiVerdict() == GeminiVerdict.PASS;
    }

    boolean isBranchOnly() {
        return geminiVerdict() == GeminiVerdict.BRANCH_ONLY;
    }

    boolean isFinalPassed() {
        return !isFailed() && goldenCase.isFinalSatisfiedBy(predictedPlaceIds);
    }

    /** 채점표의 "통과하지 못한 게시물"에 적을 건인지. 채점하지 않는 Gemini 단계는 문제로 보지 않는다. */
    boolean hasProblem() {
        return !isFinalPassed() || (isGeminiScored() && !isGeminiPassed());
    }

    boolean isFailed() {
        return failure != null;
    }

    String extractedNameText() {
        if (extractedNames.isEmpty()) {
            return "(없음)";
        }
        return extractedNames.stream()
                .map(ExtractedName::text)
                .reduce((left, right) -> left + "; " + right)
                .orElse("");
    }

    /** Gemini가 한 장소에 대해 낸 이름. 캡션 표기와 검색용 보정명 가운데 하나만 맞아도 그 장소를 뽑은 것으로 본다. */
    record ExtractedName(String captionName, String searchName) {

        private static final String BRANCH_SUFFIX = "점";

        private static boolean matches(
                String extracted,
                String answer,
                boolean ignoresBranch
        ) {
            if (extracted == null) {
                return false;
            }
            if (ignoresBranch) {
                return isSameBrand(extracted, answer);
            }
            return normalize(extracted).equals(normalize(answer));
        }

        /** 지점 낱말을 뗀 이름이 같거나, 한쪽이 다른 쪽 뒤에 낱말만 더 붙인 이름이면 같은 브랜드로 본다. */
        private static boolean isSameBrand(String left, String right) {
            if (normalize(withoutBranch(left)).equals(normalize(withoutBranch(right)))) {
                return true;
            }
            return isLeadingWordsOf(left, right) || isLeadingWordsOf(right, left);
        }

        /** "브리비트"와 "브리비트 성수"처럼 짧은 이름이 긴 이름의 앞 낱말들과 같은지 본다. 낱말 중간까지만 같은 것은 치지 않는다. */
        private static boolean isLeadingWordsOf(String shorter, String longer) {
            List<String> words = List.of(longer.strip().split("\\s+"));
            return IntStream.range(1, words.size())
                    .mapToObj(count -> String.join("", words.subList(0, count)))
                    .anyMatch(leading -> normalize(leading).equals(normalize(shorter)));
        }

        /** 띄어쓰기와 기호를 빼고 견준다. */
        private static String normalize(String name) {
            StringBuilder letters = new StringBuilder();
            name.codePoints()
                    .filter(Character::isLetterOrDigit)
                    .forEach(letters::appendCodePoint);
            return letters.toString().toLowerCase(Locale.ROOT);
        }

        /** "브뤼트피자 사상점"의 "사상점"처럼 띄어 쓴 마지막 낱말이 지점이면 뗀다. */
        private static String withoutBranch(String name) {
            String stripped = name.strip();
            int lastSpace = stripped.lastIndexOf(' ');
            if (lastSpace < 0 || !stripped.endsWith(BRANCH_SUFFIX)) {
                return stripped;
            }
            return stripped.substring(0, lastSpace);
        }

        boolean matchesAny(List<String> answers, boolean ignoresBranch) {
            return answers.stream()
                    .anyMatch(answer -> matches(captionName, answer, ignoresBranch)
                            || matches(searchName, answer, ignoresBranch));
        }

        String text() {
            if (searchName == null) {
                return captionName;
            }
            return captionName + " -> " + searchName;
        }
    }

    enum GeminiVerdict {
        PASS,
        BRANCH_ONLY,
        FAIL,
        NOT_SCORED
    }
}
