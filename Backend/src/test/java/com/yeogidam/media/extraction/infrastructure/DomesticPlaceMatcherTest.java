package com.yeogidam.media.extraction.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;

import com.yeogidam.media.extraction.domain.LocationHint;
import com.yeogidam.media.extraction.domain.LocationHint.Basis;
import com.yeogidam.media.extraction.domain.LocationHint.Type;
import com.yeogidam.media.extraction.domain.PlaceSearchHint;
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

class DomesticPlaceMatcherTest {

    private static final String LAND_LOT_ADDRESS = "서울 중구 신당동 1";
    private static final String ROAD_ADDRESS = "서울 중구 다산로39길 11-11";

    @ParameterizedTest
    @CsvSource({
            "공간의 완성, 공간의완성",
            "효레의식당, 효레의식당 속초점",
            "카페 달링허스트, 달링허스트",
            "더클라임 연남점 클라이밍, 더클라임 연남점",
            "민낙지 안산성포본점, 민낙지 성포점",
            "파이프그라운드 서울숲점, 파이프그라운드 서울숲"
    })
    void 표기나_지점_이름이_조금_달라도_같은_가게로_본다(String hintName, String placeName) {
        // given
        DomesticPlaceMatcher matcher = matcher(hint(hintName, List.of()));

        // when & then
        assertThat(matcher.findMatch(List.of(place(placeName)))).isPresent();
    }

    @ParameterizedTest
    @CsvSource({
            "장가네생삼겹, 장가네뒷고기 철산1호점",
            "폴리, 폴리어학원 송파캠퍼스",
            "안양 엔터식스, 엔터식스 안양역점",
            "민낙지 안산성포본점, 민낙지 강남점",
            "파이프그라운드 서울숲점, 파이프그라운드 한남",
            "가게이름 강남점, 가게이름 강동점",
            "성심당 본점, 성심당 대전역점",
            "파이프그라운드 서울숲점, 서울숲",
            "제주국수, 제주올래국수",
            "커피나무, 커피나라",
            "장가네 철산점, 장가네뒷고기 철산1호점"
    })
    void 이름이_다르거나_다른_지점이면_같은_가게로_보지_않는다(String hintName, String placeName) {
        // given
        DomesticPlaceMatcher matcher = matcher(hint(hintName, List.of()));

        // when & then
        assertThat(matcher.findMatch(List.of(place(placeName)))).isEmpty();
    }

    @ParameterizedTest
    @CsvSource({
            "속초시장, 속초관광수산시장",
            "누이닭&할매펍, 누이닭&할미펍"
    })
    void 줄임말이나_한_글자_오타는_지역이_맞으면_같은_가게로_본다(String hintName, String placeName) {
        // given
        DomesticPlaceMatcher matcher = matcher(hint(hintName, List.of(), region("서울 신당동")));

        // when & then
        assertThat(matcher.findMatch(List.of(place(placeName)))).isPresent();
    }

    @ParameterizedTest
    @CsvSource({
            "놀러와포차, 포차놀러와",
            "박서방우동이랑짜장이랑, 박서방메밀우동이랑짜장",
            "미네이자카야, 미네"
    })
    void 이름이_달라도_글자가_비슷하고_건물_주소가_같으면_같은_가게로_본다(String hintName, String placeName) {
        // given
        DomesticPlaceMatcher matcher = matcher(
                hint(hintName, List.of(), address("서울 중구 다산로 39길 11-11 1층")));

        // when & then
        assertThat(matcher.findMatch(List.of(place(placeName)))).isPresent();
    }

    @Test
    void 건물_주소가_같아도_이름이_전혀_다르면_같은_가게로_보지_않는다() {
        // given
        DomesticPlaceMatcher matcher = matcher(hint("롤드페인트", List.of(), address(ROAD_ADDRESS)));

        // when & then
        assertThat(matcher.findMatch(List.of(place("땡스북스")))).isEmpty();
    }

    @Test
    void 앞선_후보보다_건물_주소가_같은_후보를_먼저_고른다() {
        // given
        DomesticPlaceMatcher matcher = matcher(hint("올드빅", List.of(), address(ROAD_ADDRESS)));
        Place other = place("올드빅", "서울 마포구 서교동 1", "서울 마포구 와우산로 1");
        Place sameBuilding = place("올드빅");

        // when & then
        assertThat(matcher.findMatch(List.of(other, sameBuilding))).contains(sameBuilding);
    }

    @Test
    void 캡션_주소와_다른_곳에_있는_지점은_같은_가게로_보지_않는다() {
        // given
        DomesticPlaceMatcher matcher = matcher(hint("올드빅", List.of(), address("서울 중구 퇴계로 373")));

        // when & then
        assertThat(matcher.findMatch(List.of(place("올드빅 신당점")))).isEmpty();
    }

    @Test
    void 원문을_줄인_검색어와만_같은_가게는_고르지_않는다() {
        // given
        DomesticPlaceMatcher matcher = matcher(hint("장가네생삼겹", List.of("장가네")));

        // when & then
        assertThat(matcher.findMatch(List.of(place("장가네뒷고기 철산1호점")))).isEmpty();
    }

    @Test
    void 바로잡은_이름을_다시_줄인_검색어와만_같은_가게는_고르지_않는다() {
        // given
        DomesticPlaceMatcher matcher = matcher(hint("장가내생삼겹", List.of("장가네생삼겹", "장가네")));

        // when & then
        assertThat(matcher.findMatch(List.of(place("장가네뒷고기 철산1호점")))).isEmpty();
    }

    @Test
    void 영문_이름의_지점과_다른_한글_지점은_고르지_않는다() {
        // given
        DomesticPlaceMatcher matcher = matcher(hint("Blue Bottle 성수점", List.of("블루보틀")));

        // when & then
        assertThat(matcher.findMatch(List.of(place("블루보틀 삼청 카페")))).isEmpty();
    }

    @Test
    void 같은_건물에서는_글자만_비슷한_앞_후보보다_이름이_맞는_후보를_고른다() {
        // given
        DomesticPlaceMatcher matcher = matcher(
                hint("FRUTO FRUTA", List.of("프루토프루타"), address(ROAD_ADDRESS)));
        Place sameName = place("프루토프루타");

        // when & then
        assertThat(matcher.findMatch(List.of(place("카페온"), sameName))).contains(sameName);
    }

    @Test
    void 지점을_떼고_맞춘_가게는_지역이_다르면_고르지_않는다() {
        // given
        DomesticPlaceMatcher matcher = matcher(hint("가게이름 안양점", List.of("가게이름"), region("안양")));

        // when & then
        assertThat(matcher.findMatch(List.of(place("가게이름")))).isEmpty();
    }

    @Test
    void 지점을_떼고_맞춘_가게는_지역이_같으면_고른다() {
        // given
        DomesticPlaceMatcher matcher = matcher(hint("가게이름 신당점", List.of("가게이름"), region("신당동")));

        // when & then
        assertThat(matcher.findMatch(List.of(place("가게이름")))).isPresent();
    }

    @Test
    void 같은_건물이라도_이름의_글자가_일부만_겹치면_고르지_않는다() {
        // given
        DomesticPlaceMatcher matcher = matcher(hint("오로라 나이트 마켓", List.of(), address(ROAD_ADDRESS)));

        // when & then
        assertThat(matcher.findMatch(List.of(place("인스파이어리조트 오로라")))).isEmpty();
    }

    @Test
    void 원문을_바로잡은_검색어와_이름이_같으면_같은_가게로_본다() {
        // given
        DomesticPlaceMatcher matcher = matcher(hint("용욘선생", List.of("용용선생")));

        // when & then
        assertThat(matcher.findMatch(List.of(place("용용선생 신당점")))).isPresent();
    }

    @ParameterizedTest
    @CsvSource({
            "슬로보트 | Slowboat, 슬로보트아뜰리에",
            "Slowboat | 슬로보트, 슬로보트아뜰리에"
    })
    void 한글과_영문을_함께_적은_이름은_한쪽_표기만_맞아도_같은_건물이면_같은_가게로_본다(String hintName, String placeName) {
        // given
        DomesticPlaceMatcher matcher = matcher(hint(hintName, List.of(), address(ROAD_ADDRESS)));

        // when & then
        assertThat(matcher.findMatch(List.of(place(placeName)))).isPresent();
    }

    @ParameterizedTest
    @CsvSource({
            "슬로보트 | Slowboat, 슬로보트 강정지점",
            "모울 Room & Terrace, 모울 신사본점"
    })
    void 한글과_영문을_함께_적은_이름도_캡션_주소와_다른_곳에_있는_지점은_고르지_않는다(String hintName, String placeName) {
        // given
        DomesticPlaceMatcher matcher = matcher(hint(hintName, List.of(), address("서울 중구 퇴계로 373")));

        // when & then
        assertThat(matcher.findMatch(List.of(place(placeName)))).isEmpty();
    }

    @ParameterizedTest
    @CsvSource({
            "오밀, 오밀베이커리",
            "종로 자이온, 자이온 종로점"
    })
    void 업종이_붙은_짧은_이름이나_지역을_앞에_적은_이름은_지역_안에서_같은_가게로_본다(String hintName, String placeName) {
        // given
        DomesticPlaceMatcher matcher = new DomesticPlaceMatcher(hint(hintName, List.of(), region("종로")), jongno());

        // when & then
        assertThat(matcher.findByShortName(List.of(place(placeName, "서울 종로구 묘동 1", null, "음식점 > 제과,베이커리"))))
                .isPresent();
    }

    @ParameterizedTest
    @CsvSource({
            "소나, 소나무식당",
            "종로 자이온, 자이온메이커"
    })
    void 지역_안이라도_업종이_아닌_글자가_더_붙은_이름은_다른_가게로_본다(String hintName, String placeName) {
        // given
        DomesticPlaceMatcher matcher = new DomesticPlaceMatcher(hint(hintName, List.of(), region("종로")), jongno());

        // when & then
        assertThat(matcher.findByShortName(List.of(place(placeName, "서울 종로구 묘동 1", null, "음식점 > 한식"))))
                .isEmpty();
    }

    @Test
    void 이름이_같은_가게와_뒤에_업종이_붙은_가게가_함께_있으면_이름이_같은_가게를_고른다() {
        // given
        DomesticPlaceMatcher matcher = new DomesticPlaceMatcher(hint("종로 미광", List.of(), region("종로")), jongno());
        Place sameName = place("미광", "서울 종로구 묘동 1", null, "음식점 > 한식");

        // when & then
        assertThat(matcher.findByShortName(List.of(
                place("미광순대", "서울 종로구 묘동 2", null, "음식점 > 한식 > 순대"), sameName)))
                .contains(sameName);
    }

    @Test
    void 지역_안에_업종만_다르게_붙은_가게가_여럿이면_고르지_않는다() {
        // given
        DomesticPlaceMatcher matcher = new DomesticPlaceMatcher(hint("오밀", List.of(), region("종로")), jongno());
        String category = "음식점 > 카페,베이커리";

        // when & then
        assertThat(matcher.findByShortName(List.of(
                place("오밀베이커리", "서울 종로구 묘동 1", null, category),
                place("오밀카페", "서울 종로구 묘동 2", null, category))))
                .isEmpty();
    }

    @ParameterizedTest
    @CsvSource({
            "인스파이어 리조트 오로라 나이트 마켓, 인스파이어 몰, 인천 영종구 공항문화로 127",
            "브라운트리 안양 엔터식스점, 엔터식스안양역 라이브러리, 안양 엔터식스 만안로 232"
    })
    void 주소만으로_찾은_가게가_건물_이름만_겹치면_고르지_않는다(String name, String placeName, String address) {
        // given
        DomesticPlaceMatcher matcher = matcher(hint(name, List.of(), address(address)));

        // when & then
        assertThat(matcher.findAtAddress(List.of(place(placeName, address, null)))).isEmpty();
    }

    @Test
    void 지역_이름일_뿐인_결과는_가게로_보지_않는다() {
        // given
        DomesticPlaceMatcher matcher = matcher(hint("도희정", List.of("정자역 도희정"), region("정자역")));

        // when & then
        assertThat(matcher.findMatch(List.of(place("정자역")))).isEmpty();
    }

    @Test
    void 지역_이름이_곧_단서의_장소이면_고른다() {
        // given
        DomesticPlaceMatcher matcher = matcher(hint("서울숲", List.of(), region("서울숲")));

        // when & then
        assertThat(matcher.findMatch(List.of(place("서울숲")))).isPresent();
    }

    @Test
    void 지점을_적지_않은_브랜드는_앞선_지점보다_본점을_고른다() {
        // given
        DomesticPlaceMatcher matcher = matcher(hint("성심당", List.of()));
        Place mainBranch = place("성심당 본점");

        // when & then
        assertThat(matcher.findMatch(List.of(place("성심당 대전역점"), mainBranch))).contains(mainBranch);
    }

    @Test
    void 지점을_적지_않은_브랜드는_지역_밖의_본점보다_지역_안의_지점을_고른다() {
        // given
        DomesticPlaceMatcher matcher = new DomesticPlaceMatcher(
                hint("가게이름", List.of(), region("종로")), jongno());
        Place inRegion = place("가게이름 종로점", "서울 종로구 묘동 1", null);

        // when & then
        assertThat(matcher.findMatch(List.of(place("가게이름 본점"), inRegion))).contains(inRegion);
    }

    @Test
    void 지점도_지역도_모르는데_본점_없이_지점만_여럿이면_고르지_않는다() {
        // given
        DomesticPlaceMatcher matcher = matcher(hint("가게이름", List.of()));

        // when & then
        assertThat(matcher.findMatch(List.of(place("가게이름 강남점"), place("가게이름 강동점")))).isEmpty();
    }

    @Test
    void 지역_단서와_다른_곳에_지점만_여럿이면_지역_밖에서_고르지_않는다() {
        // given
        SearchArea area = SearchArea.ofClue(null, List.of(List.of("종로")), List.of());
        DomesticPlaceMatcher matcher = new DomesticPlaceMatcher(
                hint("가게이름", List.of(), region("종로")), area);

        // when & then
        assertThat(matcher.findOutsideArea(List.of(place("가게이름 강남점"), place("가게이름 강동점")))).isEmpty();
    }

    @Test
    void 지점도_지역도_몰라도_찾은_지점이_하나뿐이면_고른다() {
        // given
        DomesticPlaceMatcher matcher = matcher(hint("효레의식당", List.of()));

        // when & then
        assertThat(matcher.findMatch(List.of(place("효레의식당 속초점")))).isPresent();
    }

    @Test
    void 줄인_이름이_맞고_건물_주소가_같으면_같은_가게로_본다() {
        // given
        DomesticPlaceMatcher matcher = matcher(
                hint("우링 커플링반지공방", List.of("우링"), address(ROAD_ADDRESS)));

        // when & then
        assertThat(matcher.findMatch(List.of(place("우링 커플링제작소")))).isPresent();
    }

    @Test
    void 같은_건물에서는_줄인_이름만_맞는_앞_후보보다_원문_이름이_맞는_후보를_고른다() {
        // given
        DomesticPlaceMatcher matcher = matcher(
                hint("장가네생삼겹", List.of("장가네"), address(ROAD_ADDRESS)));
        Place sameName = place("장가네생삼겹");

        // when & then
        assertThat(matcher.findMatch(List.of(place("장가네뒷고기"), sameName))).contains(sameName);
    }

    @Test
    void 줄인_이름_뒤에_업종만_붙은_가게는_지역_안에서_같은_가게로_본다() {
        // given
        DomesticPlaceMatcher matcher = new DomesticPlaceMatcher(
                hint("콩코드 아그작 라떼", List.of("콩코드"), region("종로")), jongno());

        // when & then
        assertThat(matcher.findByShortName(List.of(
                place("콩코드커피", "서울 종로구 묘동 1", null, "음식점 > 카페 > 커피전문점"))))
                .isPresent();
    }

    @ParameterizedTest
    @CsvSource({
            "장가네생삼겹, 장가네, 장가네뒷고기, 음식점 > 한식 > 육류",
            "콩코드 베이커리, 콩코드, 콩코드커피, 음식점 > 카페 > 커피전문점"
    })
    void 줄인_이름이_맞아도_업종이_다르면_고르지_않는다(
            String hintName,
            String shortName,
            String placeName,
            String category
    ) {
        // given
        DomesticPlaceMatcher matcher = new DomesticPlaceMatcher(
                hint(hintName, List.of(shortName), region("종로")), jongno());

        // when & then
        assertThat(matcher.findByShortName(List.of(place(placeName, "서울 종로구 묘동 1", null, category))))
                .isEmpty();
    }

    @Test
    void 줄인_이름_뒤에_업종만_붙은_가게가_지역_안에_여럿이면_고르지_않는다() {
        // given
        DomesticPlaceMatcher matcher = new DomesticPlaceMatcher(
                hint("콩코드 아그작 라떼", List.of("콩코드"), region("종로")), jongno());
        String category = "음식점 > 카페 > 커피전문점";

        // when & then
        assertThat(matcher.findByShortName(List.of(
                place("콩코드커피", "서울 종로구 묘동 1", null, category),
                place("콩코드카페", "서울 종로구 묘동 2", null, category))))
                .isEmpty();
    }

    private DomesticPlaceMatcher matcher(PlaceSearchHint hint) {
        return new DomesticPlaceMatcher(hint, SearchArea.unknown());
    }

    private SearchArea jongno() {
        return SearchArea.ofCaptionRegions(List.of(List.of("종로")), List.of());
    }

    private PlaceSearchHint hint(String name, List<String> searchNames, LocationHint... locations) {
        return new PlaceSearchHint(name, searchNames, List.of(), List.of(locations), null);
    }

    private LocationHint address(String value) {
        return new LocationHint(Type.ADDRESS, value, Basis.CAPTION);
    }

    private LocationHint region(String value) {
        return new LocationHint(Type.REGION, value, Basis.CAPTION);
    }

    private Place place(String name) {
        return place(name, LAND_LOT_ADDRESS, ROAD_ADDRESS);
    }

    private Place place(String name, String landLotAddress, String roadAddress) {
        return place(name, landLotAddress, roadAddress, "음식점");
    }

    private Place place(
            String name,
            String landLotAddress,
            String roadAddress,
            String category
    ) {
        PlaceProfile profile = new PlaceProfile(
                new PlaceName(name),
                new Address(landLotAddress, roadAddress),
                new Coordinate(new BigDecimal("37.5"), new BigDecimal("127.0")),
                category,
                null,
                new PlaceThumbnail(null, null));
        return new Place(null, PlaceExternalSource.kakao(name, null), profile);
    }
}
