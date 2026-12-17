package com.yeogidam.media.instagram.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.yeogidam.media.exception.MediaErrorCode;
import com.yeogidam.media.exception.MediaException;
import java.net.URI;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

class InstagramShareLinkTest {

    @ParameterizedTest
    @ValueSource(strings = {
            "https://www.instagram.com/share/BAg-LHRSfV",
            "https://instagram.com/share/p/BAKO-f_Mje/",
            " https://www.instagram.com/share/reel/BAg-LHRSfV?igsh=abc "
    })
    void 경로가_share로_시작하면_공유_링크다(String value) {
        // when & then
        assertThat(InstagramShareLink.isSharePath(value)).isTrue();
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {
            "https://www.instagram.com/reel/DcVaTEdRMyP/",
            "https://www.instagram.com/p/share/",
            "https://www.instagram.com/share",
            "https://www.instagram.com/reel/ ABC /",
            "   "
    })
    void 경로가_share로_시작하지_않으면_공유_링크가_아니다(String value) {
        // when & then
        assertThat(InstagramShareLink.isSharePath(value)).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {"reel/BAg-LHRSfV/", "p/BAKO-f_Mje", "BAKO-f_Mje"})
    void 쿼리스트링을_버린_인스타그램_주소로_요청한다(String path) {
        // given
        InstagramShareLink shareLink = new InstagramShareLink("https://instagram.com/share/" + path + "?igsh=abc");

        // when
        URI requestUri = shareLink.toRequestUri();

        // then
        assertThat(requestUri).isEqualTo(URI.create("https://www.instagram.com/share/" + path));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "https://www.instagram.com/share/",
            "https://www.instagram.com/share/stories/BAg-LHRSfV",
            "https://www.instagram.com/share/reel/BAg-LHRSfV/extra",
            "https://www.instagram.com/share/BAg%20LHRSfV"
    })
    void 임시_코드_하나로_끝나지_않는_공유_경로면_예외가_발생한다(String value) {
        // when & then
        assertThatThrownBy(() -> new InstagramShareLink(value))
                .isInstanceOf(MediaException.class)
                .hasMessage(MediaErrorCode.UNSUPPORTED_LINK.getMessage());
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "https://www.instagram.com/share/reel",
            "https://www.instagram.com/share/reel/",
            "https://www.instagram.com/share/p",
            "https://www.instagram.com/share/p/"
    })
    void 종류만_있고_임시_코드가_없는_공유_경로면_예외가_발생한다(String value) {
        // when & then
        assertThatThrownBy(() -> new InstagramShareLink(value))
                .isInstanceOf(MediaException.class)
                .hasMessage(MediaErrorCode.UNSUPPORTED_LINK.getMessage());
    }

    @Test
    void 인스타그램_주소가_아니면_예외가_발생한다() {
        // given
        String value = "https://www.example.com/share/BAg-LHRSfV";

        // when & then
        assertThatThrownBy(() -> new InstagramShareLink(value))
                .isInstanceOf(MediaException.class)
                .hasMessage(MediaErrorCode.UNSUPPORTED_LINK.getMessage());
    }

    @Test
    void https_외의_스킴이면_예외가_발생한다() {
        // given
        String value = "http://www.instagram.com/share/BAg-LHRSfV";

        // when & then
        assertThatThrownBy(() -> new InstagramShareLink(value))
                .isInstanceOf(MediaException.class)
                .hasMessage(MediaErrorCode.UNSUPPORTED_LINK.getMessage());
    }
}
