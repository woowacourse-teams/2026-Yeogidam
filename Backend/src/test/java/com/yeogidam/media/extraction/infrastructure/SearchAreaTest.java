package com.yeogidam.media.extraction.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;

import com.yeogidam.place.domain.Address;
import com.yeogidam.place.domain.Coordinate;
import com.yeogidam.place.domain.Place;
import com.yeogidam.place.domain.PlaceExternalSource;
import com.yeogidam.place.domain.PlaceName;
import com.yeogidam.place.domain.PlaceProfile;
import com.yeogidam.place.domain.PlaceThumbnail;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class SearchAreaTest {

    private static final Coordinate CENTER = coordinate("37.500", "127.000");

    @ParameterizedTest
    @CsvSource({
            "37.520, 127.000, true",
            "37.530, 127.000, false"
    })
    void 중심에서_3km_안인지_본다(String latitude, String longitude, boolean expected) {
        // given
        SearchArea area = SearchArea.ofCaptionAddress(List.of(CENTER), "서울 강남구 역삼동 1");

        // when & then
        assertThat(area.contains(place("서울 강남구 역삼동 2", coordinate(latitude, longitude)))).isEqualTo(expected);
    }

    @ParameterizedTest
    @CsvSource({
            "경북, 경상북도 안동시 풍천면 1",
            "안동, 경북 안동시 풍천면 1",
            "광주, 전남광주통합특별시 북구 두암동 1",
            "성수, 서울 성동구 성수동1가 1"
    })
    void 중심에서_멀어도_주소에_지역_이름이_있으면_지역_안으로_본다(String region, String address) {
        // given
        SearchArea area = SearchArea.ofCaptionRegions(List.of(List.of(region)), List.of(CENTER));

        // when & then
        assertThat(area.contains(place(address, coordinate("36.5", "128.5")))).isTrue();
    }

    @ParameterizedTest
    @CsvSource({
            "부산 서구, 부산 강서구 명지동 1",
            "세종, 서울 종로구 세종대로 1"
    })
    void 지역_이름이_다른_낱말의_일부이면_지역_안으로_보지_않는다(String region, String address) {
        // given
        SearchArea area = SearchArea.ofCaptionRegions(List.of(List.of(region.split(" "))), List.of(CENTER));

        // when & then
        assertThat(area.contains(place(address, coordinate("36.5", "128.5")))).isFalse();
    }

    @Test
    void 위치를_모르면_어느_장소든_지역_안으로_본다() {
        // when & then
        assertThat(SearchArea.unknown().contains(place("부산 중구 중앙동 1", CENTER))).isTrue();
    }

    private static Coordinate coordinate(String latitude, String longitude) {
        return new Coordinate(new BigDecimal(latitude), new BigDecimal(longitude));
    }

    private Place place(String address, Coordinate coordinate) {
        PlaceProfile profile = new PlaceProfile(
                new PlaceName("가게"),
                new Address(address, null),
                coordinate,
                "음식점",
                null,
                new PlaceThumbnail(null, null));
        return new Place(null, PlaceExternalSource.kakao("1", null), profile);
    }
}
