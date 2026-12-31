package com.yeogidam.media.extraction.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assertions.assertAll;

import com.yeogidam.media.extraction.config.KakaoLocalProperties;
import com.yeogidam.media.extraction.domain.ExtractionFailureReason;
import com.yeogidam.media.extraction.domain.LocationHint;
import com.yeogidam.media.extraction.domain.LocationHint.Basis;
import com.yeogidam.media.extraction.domain.LocationHint.Type;
import com.yeogidam.media.extraction.domain.PlaceSearchHint;
import com.yeogidam.media.extraction.exception.ExtractionFailedException;
import com.yeogidam.place.domain.Place;
import java.io.IOException;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.params.ParameterizedTest;
import org.springframework.web.client.RestClient;

class KakaoDomesticPlaceSearcherTest {

    private FakeKakaoServer kakaoServer;

    @BeforeEach
    void setUp() throws IOException {
        kakaoServer = new FakeKakaoServer();
    }

    @AfterEach
    void tearDown() {
        kakaoServer.close();
    }

    @Test
    void 주소와_장소명으로_카카오_장소를_확인한다() {
        // given
        String address = "서울 광진구 뚝섬로27길 48";
        kakaoServer.respondWith("송화산시도삭면 광진구", documents(
                document("100", "송화산시도삭면", "서울 광진구 자양동 1", address)));
        PlaceSearchHint hint = hint("송화산시도삭면", null, Type.ADDRESS, address);

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertThat(result).hasSize(1);
        assertThat(result.getFirst().externalSource().placeId()).isEqualTo("100");
        assertThat(result.getFirst().profile().coordinate().latitude().toPlainString()).isEqualTo("37.5");
        assertThat(kakaoServer.queries()).containsExactly("송화산시도삭면 광진구");
        assertThat(kakaoServer.authorization()).isEqualTo("KakaoAK test-kakao-key");
    }

    @Test
    void 캡션_주소의_층과_호수를_제거해_도로명_주소로_검색한다() {
        // given
        String roadAddress = "서울 마포구 동교로 262-6";
        kakaoServer.respondWith("동일 마포구", documents(
                document("1129509773", "동일", "서울 마포구 연남동 387-13", roadAddress)));
        PlaceSearchHint hint = hint("동일", null, Type.ADDRESS,
                roadAddress + " 2층 201호");

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertThat(result).hasSize(1);
        assertThat(result.getFirst().externalSource().placeId()).isEqualTo("1129509773");
        assertThat(kakaoServer.queries()).containsExactly("동일 마포구");
    }

    @Test
    void 캡션_주소에서_지역을_추출해_장소명에_붙인다() {
        // given
        String captionAddress = "서울 송파구 올림픽로 300 롯데월드몰 지하1층";
        kakaoServer.respondWith("고디바 송파구", documents(
                document("1057198980", "고디바 롯데월드몰점", "서울 송파구 신천동 29",
                        "서울 송파구 올림픽로 300"),
                document("1586587280", "고디바 파르나스몰점", "서울 강남구 삼성동 159-8",
                        "서울 강남구 테헤란로 521")));
        PlaceSearchHint hint = new PlaceSearchHint("고디바", List.of(), List.of(), List.of(
                new LocationHint(Type.ADDRESS, captionAddress, Basis.CAPTION),
                new LocationHint(Type.REGION, "잠실", Basis.CAPTION)), null);

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertThat(result).hasSize(1);
        assertThat(result.getFirst().externalSource().placeId()).isEqualTo("1057198980");
        assertThat(kakaoServer.queries()).first().isEqualTo("고디바 송파구");
    }

    @Test
    void 원문으로_찾지_못하면_보정명에_지역을_붙여_찾는다() {
        // given
        kakaoServer.respondWith("송화산시도삭면 건대", documents(
                document("200", "송화산시도삭면", "서울 광진구 자양동 1", "서울 광진구 뚝섬로27길 48")));
        PlaceSearchHint hint = hint("송화산시도삭멘", "송화산시도삭면", Type.REGION, "건대");

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertAll(
                () -> assertThat(result)
                        .extracting(place -> place.externalSource().placeId())
                        .containsExactly("200"),
                () -> assertThat(kakaoServer.queries())
                        .containsExactly("송화산시도삭멘 건대", "송화산시도삭멘", "송화산시도삭면 건대"));
    }

    @Test
    void 원문과_보정명으로_모두_찾을_수_있으면_원문의_장소를_반환한다() {
        // given
        kakaoServer.respondWith("카페 목리 강진", documents(
                document("770900327", "카페목리", "전남 강진군 강진읍 목리 348", "")));
        kakaoServer.respondWith("목리 강진", documents(
                document("102607646", "강진역", "전남 강진군 강진읍 목리 265-14", "")));
        PlaceSearchHint hint = hint("카페 목리", "목리", Type.REGION, "강진");

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertAll(
                () -> assertThat(result)
                        .extracting(place -> place.externalSource().placeId())
                        .containsExactly("770900327"),
                () -> assertThat(kakaoServer.queries())
                        .containsExactly("카페 목리 강진"));
    }

    @Test
    void 지역_검색에_실패해도_보정명보다_원문_이름만_검색을_먼저_시도한다() {
        // given
        kakaoServer.respondWith("원문상호", documents(
                document("100", "원문상호", "서울 용산구 한남동 1", "")));
        kakaoServer.respondWith("보정상호 해방촌", documents(
                document("200", "보정상호", "서울 용산구 용산동2가 1", "")));
        PlaceSearchHint hint = hint("원문상호", "보정상호", Type.REGION, "해방촌");

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertAll(
                () -> assertThat(result)
                        .extracting(place -> place.externalSource().placeId())
                        .containsExactly("100"),
                () -> assertThat(kakaoServer.queries())
                        .containsExactly("원문상호 해방촌", "원문상호"));
    }

    @Test
    void 원문과_보정명으로_모두_찾지_못하면_빈_목록을_반환한다() {
        // given
        PlaceSearchHint hint = hint("원문상호", "보정상호", Type.REGION, "해방촌");

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertAll(
                () -> assertThat(result)
                        .isEmpty(),
                () -> assertThat(kakaoServer.queries())
                        .containsExactly("원문상호 해방촌", "원문상호", "보정상호 해방촌", "보정상호"));
    }

    @Test
    void 원문과_보정명이_같으면_같은_검색을_반복하지_않는다() {
        // given
        PlaceSearchHint hint = hint("원문상호", "원문상호", Type.REGION, "해방촌");

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertAll(
                () -> assertThat(result)
                        .isEmpty(),
                () -> assertThat(kakaoServer.queries())
                        .containsExactly("원문상호 해방촌", "원문상호"));
    }

    @Test
    void 주소가_없으면_Gemini의_지역_후보로_검색한다() {
        // given
        kakaoServer.respondWith("파이프그라운드 서울숲점", documents(
                document("2069090006", "파이프그라운드 한남",
                        "서울 용산구 한남동 1", "서울 용산구 한남대로27길 66"),
                document("660812438", "파이프그라운드 광화문",
                        "서울 종로구 세종로 1", "서울 종로구 세종대로 178"),
                document("93396236", "파이프그라운드 서울숲",
                        "서울 성동구 성수동1가 1", "서울 성동구 왕십리로 83-21")));
        PlaceSearchHint hint = new PlaceSearchHint("파이프그라운드 서울숲점", List.of(), List.of(),
                List.of(new LocationHint(Type.REGION, "서울숲", Basis.INFERRED)), null);

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertThat(result).hasSize(1);
        assertThat(result.getFirst().externalSource().placeId()).isEqualTo("93396236");
        assertThat(kakaoServer.queries()).containsExactly("파이프그라운드 서울숲점");
    }

    @Test
    void 이름이_맞는_첫_장소를_반환한다() {
        // given
        kakaoServer.respondWith("파이프그라운드 서울숲", documents(
                document("100", "파이프그라운드", "서울 용산구 한남동 1", "서울 용산구 한남대로27길 66"),
                document("2069090006", "파이프그라운드 한남",
                        "서울 용산구 한남동 1", "서울 용산구 한남대로27길 66"),
                document("660812438", "파이프그라운드 광화문",
                        "서울 종로구 세종로 1", "서울 종로구 세종대로 178"),
                document("93396236", "파이프그라운드 서울숲",
                        "서울 성동구 성수동1가 1", "서울 성동구 왕십리로 83-21")));
        PlaceSearchHint hint = hint("파이프그라운드", null, Type.REGION, "서울숲");

        // when & then
        assertThat(searcher().search(hint))
                .extracting(place -> place.externalSource().placeId())
                .containsExactly("100");
    }

    @Test
    void Gemini_검색_이름_단서에_지역을_붙여_검색한다() {
        // given
        kakaoServer.respondWith("파이프그라운드", documents(
                document("100", "파이프그라운드",
                        "서울 용산구 한남동 1", "서울 용산구 한남대로27길 66")));
        kakaoServer.respondWith("파이프그라운드 서울숲", documents(
                document("93396236", "파이프그라운드 서울숲",
                        "서울 성동구 성수동1가 1", "서울 성동구 왕십리로 83-21")));
        PlaceSearchHint hint = hint("파이프그라운드 서울숲점", "파이프그라운드",
                Type.REGION, "서울숲");

        // when & then
        assertThat(searcher().search(hint).getFirst().externalSource().placeId()).isEqualTo("93396236");
    }

    @Test
    void 같은_이름의_장소가_여러_곳이면_카카오_첫_결과를_반환한다() {
        // given
        kakaoServer.respondWith("올드빅", documents(
                document("100", "올드빅", "서울 용산구 용산동2가 1", ""),
                document("200", "올드빅", "서울 마포구 서교동 1", ""),
                document("300", "올드빅", "서울 강남구 신사동 1", ""),
                document("400", "올드빅", "서울 종로구 종로1가 1", "")));
        PlaceSearchHint hint = new PlaceSearchHint("올드빅", List.of(), List.of(), List.of(), null);

        // when & then
        assertThat(searcher().search(hint))
                .extracting(place -> place.externalSource().placeId())
                .containsExactly("100");
    }

    @Test
    void 첫_페이지의_첫_장소만_반환한다() {
        // given
        String firstPage = "{\"meta\":{\"is_end\":false},\"documents\":["
                + document("100", "올드빅", "서울 용산구 용산동2가 1", "") + "]}";
        String secondPage = "{\"meta\":{\"is_end\":true},\"documents\":["
                + document("200", "올드빅", "서울 마포구 서교동 1", "") + "]}";
        kakaoServer.respondWithPage("올드빅", 1, firstPage);
        kakaoServer.respondWithPage("올드빅", 2, secondPage);
        PlaceSearchHint hint = new PlaceSearchHint("올드빅", List.of(), List.of(), List.of(), null);

        // when & then
        assertThat(searcher().search(hint))
                .extracting(place -> place.externalSource().placeId())
                .containsExactly("100");
        assertThat(kakaoServer.queries()).containsExactly("올드빅");
    }

    @Test
    void 장소명과_지역으로_검색한_첫_결과를_반환한다() {
        // given
        String wrongPlace = documents(document("100", "올드빅", "서울 마포구 서교동 1", ""));
        kakaoServer.respondWith("올드빅 용산구", wrongPlace);
        PlaceSearchHint hint = hint("올드빅", null, Type.ADDRESS, "서울 용산구 녹사평대로 1");

        // when & then
        assertThat(searcher().search(hint))
                .extracting(place -> place.externalSource().placeId())
                .containsExactly("100");
    }

    @Test
    void 추론한_주소에서_지역을_추출해_검색어에_붙인다() {
        // given
        kakaoServer.respondWith("올드빅 용산구", documents(
                document("100", "올드빅", "서울 마포구 서교동 1", "서울 마포구 와우산로 1")));
        PlaceSearchHint hint = new PlaceSearchHint("올드빅", List.of(), List.of(),
                List.of(new LocationHint(Type.ADDRESS, "서울 용산구 녹사평대로 1",
                        Basis.INFERRED)), null);

        // when & then
        assertThat(searcher().search(hint).getFirst().externalSource().placeId()).isEqualTo("100");
    }

    @Test
    void 캡션의_주소가_지역_단서보다_우선한다() {
        // given
        String address = "서울 성동구 왕십리로 83-21";
        kakaoServer.respondWith("올드빅 성동구", documents(
                document("100", "올드빅", "서울 성동구 성수동1가 1", address),
                document("200", "올드빅 서울숲", "서울 용산구 한남동 1", "서울 용산구 한남대로27길 66")));
        PlaceSearchHint hint = new PlaceSearchHint("올드빅", List.of(), List.of(), List.of(
                new LocationHint(Type.ADDRESS, address, Basis.CAPTION),
                new LocationHint(Type.REGION, "서울숲", Basis.CAPTION)), null);

        // when & then
        assertThat(searcher().search(hint).getFirst().externalSource().placeId()).isEqualTo("100");
    }

    @Test
    void 지역의_위치를_모르면_결과의_주소와_비교하지_않는다() {
        // given
        kakaoServer.respondWith("파이프그라운드 서울숲", documents(
                document("2069090006", "파이프그라운드 한남",
                        "서울 용산구 한남동 1", "서울 용산구 한남대로27길 66")));
        PlaceSearchHint hint = hint("파이프그라운드", null, Type.REGION, "서울숲");

        // when & then
        assertThat(searcher().search(hint))
                .extracting(place -> place.externalSource().placeId())
                .containsExactly("2069090006");
    }

    @Test
    void 캡션_주소를_좌표로_바꿔_반경_안에서_찾는다() {
        // given
        String address = "광주 서구 금화로 278";
        kakaoServer.respondToAddress(address, "126.85", "35.14");
        kakaoServer.respondNearby("금호대패삼겹살", documents(
                document("300", "금호대패삼겹살 금호점", "광주 서구 금호동 1", address)));
        kakaoServer.respondWith("금호대패삼겹살 서구", documents(
                document("999", "이가돈", "광주 서구 치평동 1", "광주 서구 상무중앙로 1")));
        PlaceSearchHint hint = hint("금호대패삼겹살", null, Type.ADDRESS, address);

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertThat(result).extracting(place -> place.externalSource().placeId()).containsExactly("300");
        assertThat(kakaoServer.addressQueries()).containsExactly(address);
        assertThat(kakaoServer.queries()).containsExactly("금호대패삼겹살");
        assertThat(kakaoServer.lastKeywordParameters())
                .containsEntry("x", "126.85")
                .containsEntry("y", "35.14")
                .containsEntry("radius", "3000")
                .doesNotContainKey("sort");
    }

    @Test
    void 주소_뒤의_층과_호수를_떼어_가며_좌표를_찾는다() {
        // given
        String roadAddress = "서울 마포구 동교로 262-6";
        kakaoServer.respondToAddress(roadAddress, "126.92", "37.56");
        kakaoServer.respondNearby("동일", documents(
                document("1129509773", "동일", "서울 마포구 연남동 387-13", roadAddress)));
        PlaceSearchHint hint = hint("동일", null, Type.ADDRESS, roadAddress + " 2층 201호");

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertThat(result).extracting(place -> place.externalSource().placeId()).containsExactly("1129509773");
        assertThat(kakaoServer.addressQueries())
                .containsExactly(roadAddress + " 2층 201호", roadAddress + " 2층", roadAddress);
    }

    @Test
    void 주소를_좌표로_바꾸지_못하면_지역을_붙인_검색으로_돌아간다() {
        // given
        String address = "서울 광진구 뚝섬로27길 48";
        kakaoServer.respondWith("송화산시도삭면 광진구", documents(
                document("100", "송화산시도삭면", "서울 광진구 자양동 1", address)));
        PlaceSearchHint hint = hint("송화산시도삭면", null, Type.ADDRESS, address);

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertThat(result).extracting(place -> place.externalSource().placeId()).containsExactly("100");
        assertThat(kakaoServer.addressQueries()).hasSize(4);
        assertThat(kakaoServer.queries()).containsExactly("송화산시도삭면 광진구");
    }

    @Test
    void 반경_안에_결과가_없으면_지역이나_이름만으로_다시_찾지_않고_빈_목록을_반환한다() {
        // given
        String address = "부산 남구 수영로 12";
        kakaoServer.respondToAddress(address, "129.07", "35.14");
        kakaoServer.respondWith("금빛돼지 남구", documents(
                document("90134603", "금빛돼지 초읍점", "부산 부산진구 초읍동 215-30", "부산 부산진구 초읍천로 1")));
        kakaoServer.respondWith("금빛돼지", documents(
                document("90134603", "금빛돼지 초읍점", "부산 부산진구 초읍동 215-30", "부산 부산진구 초읍천로 1")));
        PlaceSearchHint hint = hint("금빛돼지", null, Type.ADDRESS, address);

        // when & then
        assertThat(searcher().search(hint)).isEmpty();
        assertThat(kakaoServer.queries()).containsExactly("금빛돼지", address);
    }

    @Test
    void 캡션_주소_반경에서_원문으로_찾지_못하면_같은_반경에서_보정명으로_찾는다() {
        // given
        String address = "서울 광진구 뚝섬로27길 48";
        kakaoServer.respondToAddress(address, "127.06", "37.54");
        kakaoServer.respondNearby("송화산시도삭면", documents(
                document("200", "송화산시도삭면", "서울 광진구 자양동 1", address)));
        PlaceSearchHint hint = hint("송화산시도삭멘", "송화산시도삭면", Type.ADDRESS, address);

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertAll(
                () -> assertThat(result)
                        .extracting(place -> place.externalSource().placeId())
                        .containsExactly("200"),
                () -> assertThat(kakaoServer.queries())
                        .containsExactly("송화산시도삭멘", "송화산시도삭면"),
                () -> assertThat(kakaoServer.lastKeywordParameters())
                        .containsEntry("x", "127.06")
                        .containsEntry("y", "37.54")
                        .containsEntry("radius", "3000"));
    }

    @Test
    void 캡션_주소_반경에서_원문과_보정명을_찾지_못해도_반경_밖으로_검색하지_않는다() {
        // given
        String address = "부산 남구 수영로 12";
        kakaoServer.respondToAddress(address, "129.07", "35.14");
        kakaoServer.respondWith("원문상호", documents(
                document("100", "원문상호", "서울 용산구 한남동 1", "")));
        kakaoServer.respondWith("보정상호", documents(
                document("200", "보정상호", "서울 용산구 한남동 2", "")));
        PlaceSearchHint hint = hint("원문상호", "보정상호", Type.ADDRESS, address);

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertAll(
                () -> assertThat(result)
                        .isEmpty(),
                () -> assertThat(kakaoServer.queries())
                        .containsExactly("원문상호", "보정상호", address));
    }

    @Test
    void 카테고리에_관계없이_첫_번째_유효_장소를_반환한다() {
        // given
        kakaoServer.respondWith("덕수궁", documents(
                documentWithCategory("1", "덕수궁", "서울 중구 정동 5-1", "여행 > 관광,명소 > 고궁,궁"),
                documentWithCategory("2", "덕수궁 카페", "서울 중구 정동 6", "음식점 > 카페")));
        PlaceSearchHint hint = new PlaceSearchHint("덕수궁", List.of(), List.of(), List.of(), null);

        // when & then
        assertThat(searcher().search(hint))
                .extracting(place -> place.externalSource().placeId())
                .containsExactly("1");
    }

    @Test
    void 음식점이_아닌_장소도_반환한다() {
        // given
        kakaoServer.respondWith("청계천", documents(
                documentWithCategory("1", "청계천", "서울 종로구 서린동 1", "여행 > 관광,명소 > 하천")));
        PlaceSearchHint hint = new PlaceSearchHint("청계천", List.of(), List.of(), List.of(), null);

        // when & then
        assertThat(searcher().search(hint))
                .extracting(place -> place.externalSource().placeId())
                .containsExactly("1");
    }

    @ParameterizedTest
    @ValueSource(strings = {"INFERRED", "VIDEO", "IMAGE"})
    void 영상과_사진에서_읽거나_추론한_주소_근처에_없으면_지역을_붙인_검색으로_돌아간다(String basis) {
        // given
        kakaoServer.respondToAddress("용봉동", "126.90", "35.18");
        kakaoServer.respondWith("미드나잇익스프레스 용봉동", documents(
                document("500", "미드나잇익스프레스", "광주 남구 양림동 66-38", "광주 남구 양림로 1")));
        PlaceSearchHint hint = new PlaceSearchHint("미드나잇익스프레스", List.of(), List.of(),
                List.of(new LocationHint(Type.ADDRESS, "용봉동", Basis.valueOf(basis))), null);

        // when & then
        assertThat(searcher().search(hint)).extracting(place -> place.externalSource().placeId()).containsExactly("500");
        assertThat(kakaoServer.queries()).containsExactly("미드나잇익스프레스", "미드나잇익스프레스 용봉동", "미드나잇익스프레스");
    }

    @ParameterizedTest
    @ValueSource(strings = {"INFERRED", "VIDEO", "IMAGE"})
    void 첨부와_추론_주소도_원문의_지역_검색까지_시도한_뒤_보정명으로_넘어간다(String basis) {
        // given
        kakaoServer.respondToAddress("용봉동", "126.90", "35.18");
        kakaoServer.respondWith("원문상호 용봉동", documents(
                documentAt("100", "원문상호", "광주 북구 용봉동 1", "126.90", "35.18")));
        kakaoServer.respondNearby("보정상호", documents(
                documentAt("200", "보정상호", "광주 북구 용봉동 2", "126.90", "35.18")));
        PlaceSearchHint hint = new PlaceSearchHint("원문상호", List.of("보정상호"), List.of(),
                List.of(new LocationHint(Type.ADDRESS, "용봉동", Basis.valueOf(basis))), null);

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertAll(
                () -> assertThat(result)
                        .extracting(place -> place.externalSource().placeId())
                        .containsExactly("100"),
                () -> assertThat(kakaoServer.queries())
                        .containsExactly("원문상호", "원문상호 용봉동"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"INFERRED", "VIDEO", "IMAGE"})
    void 첨부와_추론_주소에서_원문_검색에_모두_실패하면_보정명으로_근처부터_다시_찾는다(String basis) {
        // given
        kakaoServer.respondToAddress("용봉동", "126.90", "35.18");
        kakaoServer.respondNearby("보정상호", documents(
                documentAt("200", "보정상호", "광주 북구 용봉동 2", "126.90", "35.18")));
        PlaceSearchHint hint = new PlaceSearchHint("원문상호", List.of("보정상호"), List.of(),
                List.of(new LocationHint(Type.ADDRESS, "용봉동", Basis.valueOf(basis))), null);

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertAll(
                () -> assertThat(result)
                        .extracting(place -> place.externalSource().placeId())
                        .containsExactly("200"),
                () -> assertThat(kakaoServer.queries())
                        .containsExactly("원문상호", "원문상호 용봉동", "원문상호", "보정상호"),
                () -> assertThat(kakaoServer.lastKeywordParameters())
                        .containsEntry("x", "126.90")
                        .containsEntry("y", "35.18")
                        .containsEntry("radius", "3000"));
    }

    @Test
    void 지점_이름이_카카오와_달라_못_찾으면_지점을_떼고_찾는다() {
        // given
        kakaoServer.respondWith("민낙지 안산", documents(
                document("276107165", "민낙지 성포점", "경기 안산시 상록구 성포동 1", "")));
        PlaceSearchHint hint = hint("민낙지 안산성포본점", null, Type.REGION, "안산");

        // when & then
        assertThat(searcher().search(hint))
                .extracting(place -> place.externalSource().placeId())
                .containsExactly("276107165");
    }

    @Test
    void 지점만_여럿이던_브랜드는_다음_이름으로_지점_하나가_나와도_붙이지_않는다() {
        // given
        kakaoServer.respondWith("가게GYM", documents(
                document("1", "가게GYM 강남점", "서울 강남구 역삼동 1", ""),
                document("2", "가게GYM 구로점", "서울 구로구 구로동 1", "")));
        kakaoServer.respondWith("가게짐", documents(
                document("3", "가게GYM 신림점", "서울 관악구 신림동 1", "")));
        PlaceSearchHint hint = new PlaceSearchHint("가게GYM", List.of("가게짐"), List.of(), List.of(), null);

        // when & then
        assertThat(searcher().search(hint)).isEmpty();
    }

    @Test
    void 구분자만_있는_이름도_예외_없이_찾는다() {
        // given
        PlaceSearchHint hint = new PlaceSearchHint("&", List.of(), List.of(), List.of(), null);

        // when & then
        assertThat(searcher().search(hint)).isEmpty();
    }

    @Test
    void 이름이_다른_가게만_나오면_붙이지_않는다() {
        // given
        kakaoServer.respondWith("장가네생삼겹 광명시장", documents(
                document("1696611850", "장가네뒷고기 철산1호점", "경기 광명시 철산동 1", "")));
        PlaceSearchHint hint = hint("장가네생삼겹", null, Type.REGION, "광명시장");

        // when & then
        assertThat(searcher().search(hint)).isEmpty();
    }

    @Test
    void 카카오가_503을_반환하면_요청_예외가_발생한다() {
        // given
        kakaoServer.respondWithStatus(503);
        PlaceSearchHint hint = new PlaceSearchHint("올드빅", List.of("보정상호"), List.of(), List.of(), null);

        // when & then
        assertThatThrownBy(() -> searcher().search(hint))
                .isInstanceOf(ExtractionFailedException.class)
                .extracting(exception -> ((ExtractionFailedException) exception).reason())
                .isEqualTo(ExtractionFailureReason.PROCESSING_FAILED);
        assertThat(kakaoServer.queries())
                .isNotEmpty()
                .containsOnly("올드빅");
    }

    @ParameterizedTest
    @ValueSource(strings = {"VIDEO", "IMAGE"})
    void 미디어에서_확인한_주소의_지역을_장소_검색에_사용한다(String basis) {
        // given
        String address = "서울 광진구 뚝섬로27길 48";
        kakaoServer.respondWith("송화산시도삭면 광진구", documents(
                document("100", "송화산시도삭면", "서울 광진구 자양동 1", address)));
        PlaceSearchHint hint = new PlaceSearchHint("송화산시도삭면", List.of(), List.of(),
                List.of(new LocationHint(Type.ADDRESS, address, Basis.valueOf(basis))), null);

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertThat(result).extracting(place -> place.externalSource().placeId()).containsExactly("100");
        assertThat(kakaoServer.queries()).containsExactly("송화산시도삭면 광진구");
    }

    @ParameterizedTest
    @ValueSource(strings = {"VIDEO", "IMAGE"})
    void 미디어에서_주소_없이_지역만_확인해도_장소_검색에_사용한다(String basis) {
        // given
        kakaoServer.respondWith("올드빅 해방촌", documents(
                document("100", "올드빅", "서울 용산구 용산동2가 1", "서울 용산구 신흥로 1")));
        PlaceSearchHint hint = new PlaceSearchHint("올드빅", List.of(), List.of(),
                List.of(new LocationHint(Type.REGION, "해방촌", Basis.valueOf(basis))), null);

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertThat(result).extracting(place -> place.externalSource().placeId()).containsExactly("100");
        assertThat(kakaoServer.queries()).containsExactly("올드빅 해방촌");
    }

    @Test
    void 캡션_지역_밖의_같은_이름_가게는_붙이지_않는다() {
        // given
        kakaoServer.respondToAddress("은평구", "126.93", "37.60");
        kakaoServer.respondWith("스몰힐 은평구", documents(
                documentAt("100", "스몰힐 홍대", "서울 마포구 동교동 1", "126.92", "37.55")));
        PlaceSearchHint hint = hint("스몰힐", null, Type.REGION, "은평구");

        // when & then
        assertThat(searcher().search(hint)).isEmpty();
    }

    @Test
    void 앞선_다른_지역_가게보다_캡션_지역의_가게를_고른다() {
        // given
        kakaoServer.respondToAddress("은평구", "126.93", "37.60");
        kakaoServer.respondWith("스몰힐 은평구", documents(
                documentAt("100", "스몰힐 홍대", "서울 마포구 동교동 1", "126.92", "37.55"),
                documentAt("200", "스몰힐", "서울 은평구 응암동 1", "126.91", "37.59")));
        PlaceSearchHint hint = hint("스몰힐", null, Type.REGION, "은평구");

        // when & then
        assertThat(searcher().search(hint))
                .extracting(place -> place.externalSource().placeId())
                .containsExactly("200");
    }

    @Test
    void 행정구역이_아닌_지역은_그_위치_근처에서_찾는다() {
        // given
        kakaoServer.respondToLocation("밤리단길", documents(
                documentAt("1", "미루꾸커피 밤리단길점", "경기 고양시 일산동구 정발산동 1", "126.780", "37.670"),
                documentAt("2", "언티크 밤리단길점", "경기 고양시 일산동구 정발산동 2", "126.781", "37.671")));
        kakaoServer.respondNearby("베이먼트", documents(
                documentAt("300", "베이먼트커피", "경기 고양시 일산동구 정발산동 3", "126.782", "37.672")));
        PlaceSearchHint hint = hint("베이먼트", null, Type.REGION, "밤리단길");

        // when & then
        assertThat(searcher().search(hint))
                .extracting(place -> place.externalSource().placeId())
                .containsExactly("300");
    }

    @Test
    void 캡션_주소에서_행정구역까지만_알아내면_그_지역_전체에서_찾는다() {
        // given
        kakaoServer.respondToAddress("제주 서귀포시", "126.51", "33.25");
        kakaoServer.respondWith("바다카페 서귀포시", documents(
                documentAt("100", "바다카페", "제주특별자치도 서귀포시 성산읍 1", "126.91", "33.43")));
        PlaceSearchHint hint = hint("바다카페", null, Type.ADDRESS, "제주 서귀포시 바다빌딩");

        // when & then
        assertThat(searcher().search(hint))
                .extracting(place -> place.externalSource().placeId())
                .containsExactly("100");
    }

    @Test
    void 영상에서_읽은_지역의_가게라도_캡션_지역_밖이면_넣지_않는다() {
        // given
        kakaoServer.respondToAddress("부산", "129.07", "35.17");
        kakaoServer.respondToAddress("성수동", "127.05", "37.54");
        kakaoServer.respondWith("올드빅 성수동", documents(
                documentAt("999", "올드빅", "서울 성동구 성수동1가 1", "127.05", "37.54")));
        PlaceSearchHint hint = new PlaceSearchHint("올드빅", List.of(), List.of(), List.of(
                new LocationHint(Type.REGION, "부산", Basis.CAPTION),
                new LocationHint(Type.REGION, "성수동", Basis.VIDEO)), null);

        // when & then
        assertThat(searcher().search(hint)).isEmpty();
    }

    @Test
    void 지역_이름으로_찾은_곳이_적으면_그_밖의_가게도_받는다() {
        // given
        kakaoServer.respondToLocation("서울 근교", documents(
                documentAt("1", "서울근교펜션", "경기 가평군 가평읍 1", "127.51", "37.83")));
        kakaoServer.respondWith("올드빅", documents(
                documentAt("100", "올드빅", "경기 양평군 양평읍 1", "127.49", "37.49")));
        PlaceSearchHint hint = hint("올드빅", null, Type.REGION, "서울 근교");

        // when & then
        assertThat(searcher().search(hint))
                .extracting(place -> place.externalSource().placeId())
                .containsExactly("100");
    }

    @Test
    void 지역_이름의_검색_결과가_흩어져_있으면_지역으로_거르지_않는다() {
        // given
        kakaoServer.respondToLocation("홍대", documents(
                documentAt("1", "홍익대학교 서울캠퍼스", "서울 마포구 상수동 1", "126.92", "37.55"),
                documentAt("2", "홍익대학교 세종캠퍼스", "세종특별자치시 조치원읍 1", "127.29", "36.62")));
        kakaoServer.respondWith("올드빅 홍대", documents(
                documentAt("100", "올드빅", "서울 마포구 연남동 1", "126.99", "37.60")));
        PlaceSearchHint hint = hint("올드빅", null, Type.REGION, "홍대");

        // when & then
        assertThat(searcher().search(hint))
                .extracting(place -> place.externalSource().placeId())
                .containsExactly("100");
    }

    @Test
    void 여러_도시에_있는_길_이름만_적혀_있으면_첫_도시로_정하지_않는다() {
        // given
        kakaoServer.respondToScatteredAddress("동성로", "전남 강진군 강진읍 동성로", "경북 경주시 동성로");
        kakaoServer.respondWith("신라식당 동성로", documents(
                document("100", "신라식당", "대구 중구 남일동 90", "대구 중구 중앙대로 406-10")));
        PlaceSearchHint hint = hint("신라식당", null, Type.REGION, "동성로");

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertThat(result)
                .extracting(place -> place.externalSource().placeId())
                .containsExactly("100");
    }

    @Test
    void 위치를_모르는_단서로_지점만_여럿_나오면_붙이지_않는다() {
        // given
        kakaoServer.respondToScatteredAddress("동성로", "전남 강진군 강진읍 동성로", "경북 경주시 동성로");
        kakaoServer.respondWith("신라식당", documents(
                document("100", "신라식당 강남점", "서울 강남구 역삼동 1", "서울 강남구 테헤란로 1"),
                document("200", "신라식당 해운대점", "부산 해운대구 우동 1", "부산 해운대구 해운대로 1")));
        PlaceSearchHint hint = hint("신라식당", null, Type.REGION, "동성로");

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertThat(result).isEmpty();
    }

    @Test
    void 여러_도시에_있는_길_이름은_함께_적힌_도시로_좁혀_그_밖의_가게를_붙이지_않는다() {
        // given
        kakaoServer.respondToAddress("대구", "129", "37.0");
        kakaoServer.respondToAddress("대구 동성로", "129", "37.0");
        kakaoServer.respondToScatteredAddress("동성로", "전남 강진군 강진읍 동성로", "경북 경주시 동성로");
        kakaoServer.respondWith("신라식당", documents(
                document("100", "신라식당", "서울 강남구 역삼동 1", "서울 강남구 테헤란로 1")));
        PlaceSearchHint hint = new PlaceSearchHint("신라식당", List.of(), List.of(), List.of(
                new LocationHint(Type.REGION, "대구", Basis.CAPTION),
                new LocationHint(Type.REGION, "동성로", Basis.CAPTION)), null);

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertThat(result).isEmpty();
    }

    @Test
    void 여러_도시에_있는_동_이름이면_그_이름의_동_밖에_있는_가게는_붙이지_않는다() {
        // given
        kakaoServer.respondToScatteredAddress("신사동", "서울 강남구 신사동", "서울 은평구 신사동");
        kakaoServer.respondWith("스몰힐 신사동", documents(
                document("100", "스몰힐", "부산 부산진구 전포동 1", "부산 부산진구 서전로 1")));
        PlaceSearchHint hint = hint("스몰힐", null, Type.REGION, "신사동");

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertThat(result).isEmpty();
    }

    @Test
    void 영상에서_읽은_지역에_없으면_다른_지역의_가게도_받는다() {
        // given
        kakaoServer.respondToAddress("은평구", "126.93", "37.60");
        kakaoServer.respondWith("올드빅", documents(
                documentAt("100", "올드빅", "서울 용산구 용산동2가 1", "126.98", "37.54")));
        PlaceSearchHint hint = new PlaceSearchHint("올드빅", List.of(), List.of(),
                List.of(new LocationHint(Type.REGION, "은평구", Basis.VIDEO)), null);

        // when & then
        assertThat(searcher().search(hint))
                .extracting(place -> place.externalSource().placeId())
                .containsExactly("100");
    }

    @Test
    void 지역_밖의_지점이_검색마다_하나씩_나와도_모아서_여럿이면_붙이지_않는다() {
        // given
        kakaoServer.respondToAddress("성수동", "127.04", "37.54");
        kakaoServer.respondWith("신라식당 성수동", documents(
                documentAt("100", "신라식당 부산점", "부산 부산진구 전포동 1", "129.06", "35.15")));
        kakaoServer.respondWith("신라식당", documents(
                documentAt("200", "신라식당 대구점", "대구 중구 남일동 1", "128.59", "35.87"),
                documentAt("100", "신라식당 부산점", "부산 부산진구 전포동 1", "129.06", "35.15")));
        PlaceSearchHint hint = new PlaceSearchHint("신라식당", List.of(), List.of(),
                List.of(new LocationHint(Type.REGION, "성수동", Basis.VIDEO)), null);

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertThat(result).isEmpty();
    }

    @Test
    void 건물_이름으로_적힌_캡션_주소는_키워드_검색으로_위치를_찾는다() {
        // given
        String address = "광명역어반브릭스 2층 249호";
        kakaoServer.respondToLocation(address, documents(
                documentAt("1", "카츠린 광명", "경기 광명시 일직동 1", "126.88", "37.42")));
        kakaoServer.respondWith("미스터빠삭", documents(
                documentAt("999", "미스터빠삭 가산점", "서울 금천구 가산동 1", "126.88", "37.48")));
        PlaceSearchHint hint = hint("미스터빠삭", null, Type.ADDRESS, address);

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertAll(
                () -> assertThat(result)
                        .isEmpty(),
                () -> assertThat(kakaoServer.queries())
                        .containsExactly("미스터빠삭", address));
    }

    @Test
    void 이름으로_못_찾으면_주소만으로_찾아_이름이_비슷한_가게를_고른다() {
        // given
        String address = "서울 동작구 동작대로15길 24-9";
        kakaoServer.respondToAddress(address, "126.98", "37.48");
        kakaoServer.respondWith(address, documents(
                document("100", "행복미용실", "서울 동작구 사당동 1", address),
                document("200", "포차놀러와", "서울 동작구 사당동 1", address)));
        PlaceSearchHint hint = hint("놀러와포차", null, Type.ADDRESS, address);

        // when & then
        assertThat(searcher().search(hint))
                .extracting(place -> place.externalSource().placeId())
                .containsExactly("200");
    }

    @Test
    void 주소만으로_찾은_가게의_이름이_모두_다르면_붙이지_않는다() {
        // given
        String address = "서울 서대문구 연희맛로 17-3";
        kakaoServer.respondToAddress(address, "126.93", "37.56");
        kakaoServer.respondWith(address, documents(
                document("100", "연희정음", "서울 서대문구 연희동 1", address),
                document("200", "푸어링아웃 메라키", "서울 서대문구 연희동 1", address)));
        PlaceSearchHint hint = hint("올라이트", null, Type.ADDRESS, address);

        // when & then
        assertThat(searcher().search(hint)).isEmpty();
    }

    @Test
    void 이름과_지역으로_못_찾으면_Gemini가_만든_검색어로_찾는다() {
        // given
        String query = "카츠린 경기 광명시 양지로 17 2층 249호";
        kakaoServer.respondWith(query, documents(
                document("100", "카츠린", "경기 광명시 일직동 1", "경기 광명시 양지로 17")));
        PlaceSearchHint hint = hintWithQueries("카츠린", List.of(query));

        // when
        List<Place> result = searcher().search(hint);

        // then
        assertAll(
                () -> assertThat(result)
                        .extracting(place -> place.externalSource().placeId())
                        .containsExactly("100"),
                () -> assertThat(kakaoServer.queries())
                        .containsExactly("카츠린", query));
    }

    @Test
    void 이름으로_찾으면_Gemini가_만든_검색어는_부르지_않는다() {
        // given
        kakaoServer.respondWith("카츠린", documents(
                document("100", "카츠린", "경기 광명시 일직동 1", "")));
        PlaceSearchHint hint = hintWithQueries("카츠린", List.of("카츠린 광명역"));

        // when
        searcher().search(hint);

        // then
        assertThat(kakaoServer.queries())
                .containsExactly("카츠린");
    }

    @Test
    void Gemini가_만든_검색어로_찾아도_이름이_다른_가게는_붙이지_않는다() {
        // given
        kakaoServer.respondWith("카츠린 광명역", documents(
                document("100", "미스터빠삭", "경기 광명시 일직동 1", "")));
        PlaceSearchHint hint = hintWithQueries("카츠린", List.of("카츠린 광명역"));

        // when & then
        assertThat(searcher().search(hint))
                .isEmpty();
    }

    @Test
    void 캡션_주소를_알면_Gemini가_만든_검색어로_찾은_먼_지점은_붙이지_않는다() {
        // given
        String address = "서울 마포구 동교로 262-6";
        kakaoServer.respondToAddress(address, "126.92", "37.56");
        kakaoServer.respondWith("가게 연남동", documents(
                documentAt("100", "가게", "부산 부산진구 전포동 1", "129.06", "35.15")));
        PlaceSearchHint hint = new PlaceSearchHint("가게", List.of(), List.of("가게 연남동"), List.of(),
                List.of(new LocationHint(Type.ADDRESS, address, Basis.CAPTION)), null, List.of());

        // when & then
        assertThat(searcher().search(hint))
                .isEmpty();
    }

    @Test
    void 캡션_주소가_여러_도시에_있으면_이름으로_찾아_지번이_같은_가게를_고른다() {
        // given
        String address = "동산리 825";
        kakaoServer.respondToScatteredAddress(address, "인천 강화군 교동면 동산리 825", "대구 군위군 부계면 동산리 825");
        kakaoServer.respondWith("선호스테이", documents(
                documentAt("100", "선호스테이", "강원 속초시 조양동 1", "128.59", "38.19"),
                documentAt("200", "선호스테이", "대구 군위군 부계면 동산리 825", "128.64", "36.07")));
        PlaceSearchHint hint = hint("선호스테이", null, Type.ADDRESS, address);

        // when & then
        assertThat(searcher().search(hint))
                .extracting(place -> place.externalSource().placeId())
                .containsExactly("200");
    }

    @Test
    void 캡션_주소가_여러_도시에_있을_때_지번이_다른_같은_이름_가게는_붙이지_않는다() {
        // given
        String address = "동산리 825";
        kakaoServer.respondToScatteredAddress(address, "인천 강화군 교동면 동산리 825", "대구 군위군 부계면 동산리 825");
        kakaoServer.respondWith("선호스테이", documents(
                documentAt("100", "선호스테이", "강원 속초시 조양동 1", "128.59", "38.19")));
        PlaceSearchHint hint = hint("선호스테이", null, Type.ADDRESS, address);

        // when & then
        assertThat(searcher().search(hint)).isEmpty();
    }

    @Test
    void 캡션_주소가_여러_도시에_있어도_캡션_지역으로_좁혀지면_그_근처에서_찾는다() {
        // given
        String address = "동산리 825";
        kakaoServer.respondToScatteredAddress(address, "인천 강화군 교동면 동산리 825", "대구 군위군 부계면 동산리 825");
        kakaoServer.respondNearby("선호스테이", documents(
                documentAt("200", "선호스테이", "대구 군위군 부계면 동산리 830", "129.0", "37.0")));
        PlaceSearchHint hint = new PlaceSearchHint("선호스테이", List.of(), List.of(), List.of(
                new LocationHint(Type.ADDRESS, address, Basis.CAPTION),
                new LocationHint(Type.REGION, "군위", Basis.CAPTION)), null);

        // when & then
        assertThat(searcher().search(hint))
                .extracting(place -> place.externalSource().placeId())
                .containsExactly("200");
    }

    private KakaoDomesticPlaceSearcher searcher() {
        KakaoLocalProperties properties = new KakaoLocalProperties("test-kakao-key");
        KakaoLocalClient client = new KakaoLocalClient(RestClient.create(), properties, kakaoServer.endpoint());
        return new KakaoDomesticPlaceSearcher(client, new SearchAreaFinder(client));
    }

    private PlaceSearchHint hint(String name, String searchName, Type type, String location) {
        return new PlaceSearchHint(name, searchNames(searchName), List.of(),
                List.of(new LocationHint(type, location, Basis.CAPTION)), null);
    }

    private PlaceSearchHint hintWithQueries(String name, List<String> searchQueries) {
        return new PlaceSearchHint(name, List.of(), searchQueries, List.of(), List.of(), null, List.of());
    }

    private List<String> searchNames(String searchName) {
        return Stream.ofNullable(searchName)
                .toList();
    }

    private String documents(String... documents) {
        return "{\"documents\":[" + String.join(",", documents) + "]}";
    }

    private String document(String id, String name, String address, String roadAddress) {
        return documentWithCategory(id, name, address, "음식점 > 중식", roadAddress);
    }

    private String documentAt(
            String id,
            String name,
            String address,
            String longitude,
            String latitude
    ) {
        return document(id, name, address, "")
                .replace("127.0", longitude)
                .replace("37.5", latitude);
    }

    private String documentWithCategory(String id, String name, String address, String category) {
        return documentWithCategory(id, name, address, category, "");
    }

    private String documentWithCategory(String id, String name, String address, String category, String roadAddress) {
        return """
                {"id":"%s","place_name":"%s","address_name":"%s","road_address_name":"%s",
                 "x":"127.0","y":"37.5","category_name":"%s","phone":"",
                 "place_url":"https://place.map.kakao.com/%s"}
                """.formatted(id, name, address, roadAddress, category, id);
    }
}
