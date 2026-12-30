package com.yeogidam.media.extraction.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

class SuggestedQueriesTest {

    @Test
    void 원문_상호와_같은_언어의_검색어를_먼저_찾는다() {
        // given
        SuggestedQueries queries = new SuggestedQueries("올드빅", List.of("Oldbig Haebangchon", "올드빅 해방촌"));

        // when & then
        assertThat(queries.excluding(List.of()))
                .containsExactly("올드빅 해방촌", "Oldbig Haebangchon");
    }

    @Test
    void 영문_상호는_영문_검색어를_먼저_찾는다() {
        // given
        SuggestedQueries queries = new SuggestedQueries("OLDBIG", List.of("올드빅 해방촌", "OLDBIG Haebangchon"));

        // when & then
        assertThat(queries.excluding(List.of()))
                .containsExactly("OLDBIG Haebangchon", "올드빅 해방촌");
    }

    @Test
    void 같은_언어는_4개_다른_언어는_3개까지만_찾는다() {
        // given
        SuggestedQueries queries = new SuggestedQueries("가게", List.of(
                "가게 가", "가게 나", "가게 다", "가게 라", "가게 마",
                "shop a", "shop b", "shop c", "shop d"));

        // when & then
        assertThat(queries.excluding(List.of()))
                .containsExactly("가게 가", "가게 나", "가게 다", "가게 라", "shop a", "shop b", "shop c");
    }

    @Test
    void 이미_찾아본_검색어와_순서만_다른_검색어는_뺀다() {
        // given
        SuggestedQueries queries = new SuggestedQueries("올드빅", List.of(
                "올드빅 해방촌", "용산구 올드빅", "올드빅 용산구"));

        // when & then
        assertThat(queries.excluding(List.of("해방촌 올드빅")))
                .containsExactly("용산구 올드빅");
    }
}
