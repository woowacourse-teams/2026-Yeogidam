package com.yeogidam.media.extraction.eval;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assertions.assertAll;

import com.yeogidam.media.extraction.eval.DomesticCaseScore.GeminiVerdict;
import com.yeogidam.media.extraction.eval.DomesticGoldenCase.FinalExpectation;
import com.yeogidam.media.extraction.eval.DomesticGoldenCase.GeminiExpectation;
import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

class DomesticGoldenSetScoringTest {

    @Test
    void 국내_골든셋_파일은_유형_8가지를_5건씩_담는다() throws IOException {
        // when
        List<DomesticGoldenCase> cases = DomesticGoldenCase.readAll(Path.of("eval/golden/domestic-cases.csv"));

        // then
        Map<Integer, Long> countsByType = cases.stream()
                .collect(Collectors.groupingBy(DomesticGoldenCase::typeNo, Collectors.counting()));
        assertAll(
                () -> assertThat(cases).hasSize(40),
                () -> assertThat(countsByType.keySet()).containsExactlyInAnyOrder(1, 2, 3, 4, 5, 6, 7, 8),
                () -> assertThat(countsByType.values()).containsOnly(5L)
        );
    }

    @Test
    void 띄어쓰기와_기호만_다른_이름은_Gemini_단계를_통과한다() {
        // given
        DomesticGoldenCase goldenCase = placeCase(List.of("누이닭&할매펍"), List.of("누이닭&할미펍"), List.of("K:1"));

        // when
        DomesticCaseScore score = DomesticCaseScore.of(goldenCase, List.of("누이닭 & 할매펍"), List.of("K:1"));

        // then
        assertThat(score.geminiVerdict()).isEqualTo(GeminiVerdict.PASS);
    }

    @Test
    void 지도_등록명과_같은_이름도_Gemini_단계를_통과한다() {
        // given
        DomesticGoldenCase goldenCase = placeCase(List.of("놀러와포차"), List.of("포차놀러와"), List.of("K:1"));

        // when
        DomesticCaseScore score = DomesticCaseScore.of(goldenCase, List.of("포차놀러와"), List.of("K:1"));

        // then
        assertThat(score.geminiVerdict()).isEqualTo(GeminiVerdict.PASS);
    }

    @Test
    void 지점만_다른_이름은_지점만_다름으로_표시한다() {
        // given
        DomesticGoldenCase goldenCase = placeCase(List.of("브뤼트피자 사상점"), List.of("브뤼트피자 사상점"), List.of("K:1"));

        // when
        DomesticCaseScore score = DomesticCaseScore.of(goldenCase, List.of("브뤼트피자"), List.of("K:1"));

        // then
        assertThat(score.geminiVerdict()).isEqualTo(GeminiVerdict.BRANCH_ONLY);
    }

    @Test
    void 한쪽이_다른_쪽을_포함하기만_하는_이름은_Gemini_단계에서_틀린다() {
        // given
        DomesticGoldenCase goldenCase = placeCase(List.of("미네이자카야"), List.of("미네이자카야"), List.of("K:1"));

        // when
        DomesticCaseScore score = DomesticCaseScore.of(goldenCase, List.of("미네"), List.of("K:1"));

        // then
        assertThat(score.geminiVerdict()).isEqualTo(GeminiVerdict.FAIL);
    }

    @Test
    void 정답에_없는_이름을_더_뽑으면_Gemini_단계에서_틀린다() {
        // given
        DomesticGoldenCase goldenCase = placeCase(List.of("책보냥"), List.of("책보냥"), List.of("K:1"));

        // when
        DomesticCaseScore score = DomesticCaseScore.of(goldenCase, List.of("책보냥", "성북동"), List.of("K:1"));

        // then
        assertThat(score.geminiVerdict()).isEqualTo(GeminiVerdict.FAIL);
    }

    @Test
    void 채점하지_않는_이름은_더_뽑아도_Gemini_단계를_통과한다() {
        // given
        DomesticGoldenCase goldenCase = new DomesticGoldenCase("G2-99", 2, "한 곳, 이름만 있음",
                "https://www.instagram.com/p/a/",
                GeminiExpectation.HINTS, FinalExpectation.PLACES, List.of("책보냥"), List.of("책보냥"), List.of("K:1"),
                List.of(), List.of("김포공항"));

        // when
        DomesticCaseScore score = DomesticCaseScore.of(goldenCase, List.of("책보냥", "김포공항"), List.of("K:1"));

        // then
        assertThat(score.geminiVerdict()).isEqualTo(GeminiVerdict.PASS);
    }

    @Test
    void 단서가_없어야_하는_게시물에서_이름을_뽑으면_Gemini_단계에서_틀린다() {
        // given
        DomesticGoldenCase goldenCase = noPlaceCase();

        // when
        DomesticCaseScore score = DomesticCaseScore.of(goldenCase, List.of("성심당"), List.of());

        // then
        assertThat(score.geminiVerdict()).isEqualTo(GeminiVerdict.FAIL);
    }

    @Test
    void 붙이지_말아야_하는_게시물에_장소가_붙으면_최종에서_틀린다() {
        // given
        DomesticGoldenCase goldenCase = noPlaceCase();

        // when
        DomesticCaseScore score = DomesticCaseScore.of(goldenCase, List.of(), List.of("K:17733090"));

        // then
        assertThat(score.isFinalPassed()).isFalse();
    }

    @Test
    void 정답_장소가_모두_붙으면_순서가_달라도_최종을_통과한다() {
        // given
        DomesticGoldenCase goldenCase = placeCase(List.of("가", "나"), List.of("가", "나"), List.of("K:1", "G:2"));

        // when
        DomesticCaseScore score = DomesticCaseScore.of(goldenCase, List.of("가", "나"), List.of("G:2", "K:1"));

        // then
        assertThat(score.isFinalPassed()).isTrue();
    }

    @Test
    void 정답_장소가_하나라도_빠지면_최종에서_틀린다() {
        // given
        DomesticGoldenCase goldenCase = placeCase(List.of("가", "나"), List.of("가", "나"), List.of("K:1", "G:2"));

        // when
        DomesticCaseScore score = DomesticCaseScore.of(goldenCase, List.of("가", "나"), List.of("K:1"));

        // then
        assertThat(score.isFinalPassed()).isFalse();
    }

    @Test
    void 정답에_없는_장소가_더_붙으면_최종에서_틀린다() {
        // given
        DomesticGoldenCase goldenCase = placeCase(List.of("가", "나"), List.of("가", "나"), List.of("K:1", "G:2"));

        // when
        DomesticCaseScore score = DomesticCaseScore.of(goldenCase, List.of("가", "나"), List.of("K:1", "G:2", "K:3"));

        // then
        assertThat(score.isFinalPassed()).isFalse();
    }

    @Test
    void 원래_지도에_없는_곳은_아무것도_안_붙으면_최종을_통과한다() {
        // when
        DomesticCaseScore score = DomesticCaseScore.of(venueCase(), List.of("코치 팝업"), List.of());

        // then
        assertThat(score.isFinalPassed()).isTrue();
    }

    @Test
    void 원래_지도에_없는_곳은_열린_곳이_붙으면_최종을_통과한다() {
        // when
        DomesticCaseScore score = DomesticCaseScore.of(venueCase(), List.of("무신사 스페이스 서울숲"), List.of("K:118660543"));

        // then
        assertThat(score.isFinalPassed()).isTrue();
    }

    @Test
    void 원래_지도에_없는_곳에_다른_가게가_붙으면_최종에서_틀린다() {
        // when
        DomesticCaseScore score = DomesticCaseScore.of(venueCase(), List.of("코치"), List.of("K:999"));

        // then
        assertThat(score.isFinalPassed()).isFalse();
    }

    @Test
    void 원래_지도에_없는_곳은_실행에_실패해도_Gemini_단계_분모에_넣지_않는다() {
        // when
        DomesticCaseScore score = DomesticCaseScore.failed(venueCase(), "수집 실패: 캡션 없음");

        // then
        assertAll(
                () -> assertThat(score.isGeminiScored()).isFalse(),
                () -> assertThat(score.isFinalPassed()).isFalse()
        );
    }

    @Test
    void 지점_낱말이_점으로_끝나지_않아도_뒤에_붙은_낱말만_다르면_지점만_다름으로_표시한다() {
        // given
        DomesticGoldenCase goldenCase = placeCase(List.of("브리비트 성수"), List.of("브리비트 성수"), List.of("K:1"));

        // when
        DomesticCaseScore score = DomesticCaseScore.of(goldenCase, List.of("브리비트"), List.of("K:1"));

        // then
        assertThat(score.geminiVerdict()).isEqualTo(GeminiVerdict.BRANCH_ONLY);
    }

    @Test
    void 같은_브랜드의_두_지점을_브랜드_이름으로만_뽑으면_지점만_다름으로_표시한다() {
        // given
        DomesticGoldenCase goldenCase = placeCase(List.of("뚱땅찌개 본점", "뚱땅찌개 2호점"),
                List.of("뚱땅찌개 본점", "뚱땅찌개 2호점"), List.of("K:1", "K:2"));

        // when
        DomesticCaseScore score = DomesticCaseScore.of(goldenCase, List.of("뚱땅찌개", "뚱땅찌개"), List.of("K:1", "K:2"));

        // then
        assertThat(score.geminiVerdict()).isEqualTo(GeminiVerdict.BRANCH_ONLY);
    }

    @Test
    void 정답_이름이_비어_있으면_예외가_발생한다() {
        // when & then
        assertThatThrownBy(() -> placeCase(List.of(" "), List.of("가"), List.of("K:1")))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void 원래_지도에_없는_곳은_Gemini_단계를_채점하지_않는다() {
        // when
        DomesticCaseScore score = DomesticCaseScore.of(venueCase(), List.of("무신사 스페이스 서울숲"), List.of("K:118660543"));

        // then
        assertThat(score.geminiVerdict()).isEqualTo(GeminiVerdict.NOT_SCORED);
    }

    @Test
    void 실행에_실패한_게시물은_두_점수_모두_틀린다() {
        // when
        DomesticCaseScore score = DomesticCaseScore.failed(noPlaceCase(), "수집 실패: 캡션 없음");

        // then
        assertAll(
                () -> assertThat(score.geminiVerdict()).isEqualTo(GeminiVerdict.FAIL),
                () -> assertThat(score.isFinalPassed()).isFalse()
        );
    }

    private DomesticGoldenCase placeCase(List<String> captionNames, List<String> mapNames, List<String> placeIds) {
        return new DomesticGoldenCase("G1-99", 1, "한 곳, 이름과 주소 있음", "https://www.instagram.com/p/a/",
                GeminiExpectation.HINTS, FinalExpectation.PLACES, captionNames, mapNames, placeIds,
                List.of(), List.of());
    }

    private DomesticGoldenCase noPlaceCase() {
        return new DomesticGoldenCase("G7-99", 7, "장소 소개가 아님", "https://www.instagram.com/p/b/",
                GeminiExpectation.NO_HINT, FinalExpectation.NO_PLACE, List.of(), List.of(), List.of(),
                List.of(), List.of());
    }

    private DomesticGoldenCase venueCase() {
        return new DomesticGoldenCase("G1-98", 1, "한 곳, 이름과 주소 있음", "https://www.instagram.com/p/c/",
                GeminiExpectation.HINTS, FinalExpectation.VENUE_OR_NONE, List.of("코치 팝업"), List.of(), List.of(),
                List.of("K:118660543"), List.of());
    }
}
