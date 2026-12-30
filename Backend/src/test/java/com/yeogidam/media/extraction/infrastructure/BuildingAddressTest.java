package com.yeogidam.media.extraction.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class BuildingAddressTest {

    @ParameterizedTest
    @CsvSource({
            "서울 중구 다산로 39길 11-11 1층, 서울 중구 다산로39길 11-11",
            "전남 광주 광산구 임방울대로826번길 15 1층, 전남광주통합특별시 광산구 임방울대로826번길 15",
            "서울 용산구 이태원로 27가길 12, 서울 용산구 이태원로27가길 12",
            "서울 중구 을지로 3가 5-1, 서울 중구 을지로3가 5-1",
            "서울 강남구 역삼동 123번지, 서울 강남구 역삼동 123",
            "성북구 성북로10가길 21, 서울 성북구 성북로10가길 21"
    })
    void 표기가_달라도_같은_건물이면_같다고_본다(String written, String registered) {
        // given
        BuildingAddress building = BuildingAddress.find(written).orElseThrow();

        // when & then
        assertThat(building.isAt(registered)).isTrue();
    }

    @ParameterizedTest
    @CsvSource({
            "대전 중앙로 12, 강원특별자치도 춘천시 중앙로 12",
            "서울 중구 다산로 11, 서울 중구 다산로 11-1",
            "서울 중구 퇴계로 373, 서울 중구 다산로 373"
    })
    void 도시나_길이나_번호가_다르면_다른_건물로_본다(String written, String registered) {
        // given
        BuildingAddress building = BuildingAddress.find(written).orElseThrow();

        // when & then
        assertThat(building.isAt(registered)).isFalse();
    }

    @Test
    void 건물_번호가_없는_주소에서는_찾지_않는다() {
        // when & then
        assertThat(BuildingAddress.find("부산 부산진구 전포동")).isEmpty();
    }
}
