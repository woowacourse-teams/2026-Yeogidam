package com.yeogidam.media.instagram.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assertions.assertAll;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;

import com.yeogidam.media.exception.MediaErrorCode;
import com.yeogidam.media.exception.MediaException;
import com.yeogidam.media.instagram.domain.InstagramShareLink;
import com.yeogidam.media.instagram.domain.InstagramUrl;
import com.yeogidam.media.instagram.domain.MediaShortcode;
import java.net.SocketTimeoutException;
import java.net.URI;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

/** 인스타그램 응답은 2026-12-12에 로컬에서 받은 첫 응답(302와 Location)의 모양을 따른다. */
@ExtendWith(OutputCaptureExtension.class)
class RedirectInstagramShareLinkResolverTest {

    private static final String SHARE_URL = "https://www.instagram.com/share/BAg-LHRSfV";
    private static final InstagramShareLink SHARE_LINK = new InstagramShareLink(SHARE_URL);

    private MockRestServiceServer server;
    private RedirectInstagramShareLinkResolver resolver;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        resolver = new RedirectInstagramShareLinkResolver(builder.build());
    }

    @Test
    void 첫_응답의_Location에서_쿼리스트링을_버린_원래_게시물_주소를_얻는다() {
        // given
        respondWithLocation("https://www.instagram.com/reel/DgUusUhxd_w/?bqrl=MTB2NW5nd2xxNTZubg%3D%3D");

        // when
        InstagramUrl instagramUrl = resolver.resolve(SHARE_LINK);

        // then
        assertAll(
                () -> assertThat(instagramUrl.getMediaShortcode()).isEqualTo(new MediaShortcode("DgUusUhxd_w")),
                () -> assertThat(instagramUrl.getSharedUrl()).isEqualTo("https://www.instagram.com/reel/DgUusUhxd_w/")
        );
    }

    @Test
    void Location이_상대_경로여도_원래_게시물_주소를_얻는다() {
        // given
        respondWithLocation("/p/DDwv5NgM0XU/?igsh=abc");

        // when
        InstagramUrl instagramUrl = resolver.resolve(SHARE_LINK);

        // then
        assertThat(instagramUrl.getSharedUrl()).isEqualTo("https://www.instagram.com/p/DDwv5NgM0XU/");
    }

    @ParameterizedTest
    @CsvSource({
            "https://www.instagram.com/someone/, www.instagram.com/someone/",
            "https://www.instagram.com/challenge/?next=%2Fshare%2FBAg-LHRSfV, www.instagram.com/challenge/",
            "https://www.instagram.com/accounts/login/?next=%2Fshare%2FBAg-LHRSfV, www.instagram.com/accounts/login/",
            "https://www.facebook.com/unsupportedbrowser, www.facebook.com/unsupportedbrowser",
            "https://www.example.com/reel/DgUusUhxd_w/, www.example.com/reel/DgUusUhxd_w/"
    })
    void Location이_릴스나_게시물_주소가_아니면_확인_실패_예외가_발생하고_요청한_경로와_Location을_남긴다(
            String location, String loggedLocation, CapturedOutput output) {
        // given
        respondWithLocation(location);

        // when & then
        assertAll(
                () -> assertThatThrownBy(() -> resolver.resolve(SHARE_LINK))
                        .isInstanceOf(MediaException.class)
                        .hasMessage(MediaErrorCode.SHARE_LINK_UNRESOLVED.getMessage()),
                () -> assertThat(output.getOut())
                        .contains("경로=/share/BAg-LHRSfV, Location=" + loggedLocation)
                        .doesNotContain("next=")
        );
    }

    /** 스토리도 /share/{임시코드} 모양으로 공유된다. 2026-12-18에 받은 Location의 모양을 따른다. */
    @Test
    void 스토리_공유_링크라서_Location이_스토리_주소면_지원하지_않는_링크_예외가_발생한다() {
        // given
        respondWithLocation("https://www.instagram.com/stories/someone/3790000000000000000?igsh=abc");

        // when & then
        assertThatThrownBy(() -> resolver.resolve(SHARE_LINK))
                .isInstanceOf(MediaException.class)
                .hasMessage(MediaErrorCode.UNSUPPORTED_LINK.getMessage());
    }

    @Test
    void 없는_공유_링크라서_404를_받으면_예외가_발생한다() {
        // given
        server.expect(requestTo(SHARE_URL))
                .andRespond(withStatus(HttpStatus.NOT_FOUND));

        // when & then
        assertThatThrownBy(() -> resolver.resolve(SHARE_LINK))
                .isInstanceOf(MediaException.class)
                .hasMessage(MediaErrorCode.UNSUPPORTED_LINK.getMessage());
    }

    @Test
    void 없는_공유_링크라서_Location_없이_200을_받으면_지원하지_않는_링크로_거절하고_요청한_경로를_남긴다(CapturedOutput output) {
        // given
        server.expect(requestTo(SHARE_URL))
                .andRespond(withStatus(HttpStatus.OK));

        // when & then
        assertAll(
                () -> assertThatThrownBy(() -> resolver.resolve(SHARE_LINK))
                        .isInstanceOf(MediaException.class)
                        .hasMessage(MediaErrorCode.UNSUPPORTED_LINK.getMessage()),
                () -> assertThat(output.getOut())
                        .contains("인스타그램이 주소를 알려 주지 않았습니다(200). 경로=/share/BAg-LHRSfV")
        );
    }

    @ParameterizedTest
    @ValueSource(ints = {429, 500, 503})
    void 리다이렉트도_없는_링크도_아닌_응답이면_확인_실패_예외가_발생한다(int status) {
        // given
        server.expect(requestTo(SHARE_URL))
                .andRespond(withStatus(HttpStatus.valueOf(status)));

        // when & then
        assertThatThrownBy(() -> resolver.resolve(SHARE_LINK))
                .isInstanceOf(MediaException.class)
                .hasMessage(MediaErrorCode.SHARE_LINK_UNRESOLVED.getMessage());
    }

    @Test
    void 응답을_받지_못하면_확인_실패_예외가_발생한다() {
        // given
        server.expect(requestTo(SHARE_URL))
                .andRespond(request -> {
                    throw new SocketTimeoutException("timeout");
                });

        // when & then
        assertThatThrownBy(() -> resolver.resolve(SHARE_LINK))
                .isInstanceOf(MediaException.class)
                .hasMessage(MediaErrorCode.SHARE_LINK_UNRESOLVED.getMessage());
    }

    private void respondWithLocation(String location) {
        server.expect(requestTo(SHARE_URL))
                .andRespond(withStatus(HttpStatus.FOUND).location(URI.create(location)));
    }
}
