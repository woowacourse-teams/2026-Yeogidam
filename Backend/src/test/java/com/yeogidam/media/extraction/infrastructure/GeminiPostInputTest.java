package com.yeogidam.media.extraction.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertAll;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class GeminiPostInputTest {

    @Test
    void 게시물을_작성자와_본문과_해시태그로_나눈다() {
        // given
        String caption = "katsurin_gm on November 18, 2026: \"돈까스 만나는 시간\n#광명역맛집 #돈까스 @katsurin_menu\".";

        // when
        GeminiPostInput input = GeminiPostInput.from(caption);

        // then
        assertAll(
                () -> assertThat(input.authorUsername()).isEqualTo("katsurin_gm"),
                () -> assertThat(input.body()).isEqualTo("돈까스 만나는 시간\n#광명역맛집 #돈까스 @katsurin_menu"),
                () -> assertThat(input.hashtags()).containsExactly("광명역맛집", "돈까스")
        );
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "1,340 likes, 13 comments - knewnew.official on November 18, 2026: ",
            "27K likes, 61 comments - knewnew.official - November 18, 2026: ",
            "knewnew.official on November 18, 2026: "
    })
    void 인스타그램이_앞에_붙인_좋아요_수와_작성자와_날짜를_본문에서_빼고_작성자_계정을_읽는다(String header) {
        // given
        String body = "건대 \"카페\" 모음\n#건대카페";
        String caption = header + "\"" + body + "\".";

        // when
        GeminiPostInput input = GeminiPostInput.from(caption);

        // then
        assertAll(
                () -> assertThat(input.authorUsername()).isEqualTo("knewnew.official"),
                () -> assertThat(input.body()).isEqualTo(body)
        );
    }

    @Test
    void 인스타그램이_붙인_머리말이_없으면_캡션_전체를_본문으로_쓴다() {
        // given
        String caption = "오늘의 메뉴: \"돈까스\"";

        // when
        GeminiPostInput input = GeminiPostInput.from(caption);

        // then
        assertThat(input.body()).isEqualTo("오늘의 메뉴: \"돈까스\"");
    }

    @Test
    void 해시태그가_없으면_빈_목록이다() {
        // given
        String caption = "친구들과 나들이";

        // when
        GeminiPostInput input = GeminiPostInput.from(caption);

        // then
        assertThat(input.hashtags()).isEmpty();
    }
}
