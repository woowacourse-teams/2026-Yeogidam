package com.yeogidam.media.instagram.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assertions.assertAll;

import com.yeogidam.media.exception.MediaErrorCode;
import com.yeogidam.media.exception.MediaException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class InstagramUrlTest {

    @ParameterizedTest
    @ValueSource(strings = {
            "https://www.instagram.com/reel/DcVaTEdRMyP/",
            " https://instagram.com/reel/DcVaTEdRMyP?igsh=abc "
    })
    void 릴스_경로인지_판단한다(String value) {
        // given
        InstagramUrl url = new InstagramUrl(value);

        // when & then
        assertThat(url.isReel()).isTrue();
    }

    @Test
    void 일반_게시물_경로는_릴스가_아니다() {
        // given
        InstagramUrl url = new InstagramUrl("https://www.instagram.com/p/DcVaTEdRMyP/");

        // when & then
        assertThat(url.isReel()).isFalse();
    }

    @Test
    void 지원하는_릴스_링크로_생성된다() {
        // given
        String url = "https://www.instagram.com/reel/DcVaTEdRMyP/";

        // when & then
        assertThatCode(() -> new InstagramUrl(url))
                .doesNotThrowAnyException();
    }

    @Test
    void 지원하는_게시글_링크로_생성된다() {
        // given
        String url = "https://www.instagram.com/p/DPP0xjkEoi3/";

        // when & then
        assertThatCode(() -> new InstagramUrl(url))
                .doesNotThrowAnyException();
    }

    @Test
    void reels_경로는_reel_경로와_같은_게시물로_받는다() {
        // given
        String url = "https://www.instagram.com/reels/DcVaTEdRMyP/?igsh=abc";

        // when
        InstagramUrl instagramUrl = new InstagramUrl(url);

        // then
        assertAll(
                () -> assertThat(instagramUrl).isEqualTo(new InstagramUrl("https://www.instagram.com/reel/DcVaTEdRMyP/")),
                () -> assertThat(instagramUrl.isReel()).isTrue()
        );
    }

    @Test
    void reels_경로는_게시물_페이지를_열_수_있는_reel_주소로_보관한다() {
        // given
        String url = "https://instagram.com/reels/DcVaTEdRMyP";

        // when
        InstagramUrl instagramUrl = new InstagramUrl(url);

        // then
        assertThat(instagramUrl.getSharedUrl()).isEqualTo("https://www.instagram.com/reel/DcVaTEdRMyP/");
    }

    @Test
    void 링크에서_미디어_shortcode를_뽑는다() {
        // given
        String url = "https://www.instagram.com/reel/DcVaTEdRMyP/";

        // when
        InstagramUrl instagramUrl = new InstagramUrl(url);

        // then
        assertThat(instagramUrl.getMediaShortcode())
                .isEqualTo(new MediaShortcode("DcVaTEdRMyP"));
    }

    @Test
    void 앱_공유가_붙이는_쿼리스트링은_버린다() {
        // given
        String url = "https://www.instagram.com/p/DPP0xjkEoi3/?igsh=d3luM3I0cGNheW9o";

        // when
        InstagramUrl instagramUrl = new InstagramUrl(url);

        // then
        assertThat(instagramUrl.getMediaShortcode())
                .isEqualTo(new MediaShortcode("DPP0xjkEoi3"));
    }

    @Test
    void 링크가_null이면_예외가_발생한다() {
        // given
        String url = null;

        // when & then
        assertThatThrownBy(() -> new InstagramUrl(url))
                .isInstanceOf(MediaException.class)
                .hasMessage(MediaErrorCode.INVALID_LINK.getMessage());
    }

    @Test
    void 링크가_공백뿐이면_예외가_발생한다() {
        // given
        String url = "   ";

        // when & then
        assertThatThrownBy(() -> new InstagramUrl(url))
                .isInstanceOf(MediaException.class)
                .hasMessage(MediaErrorCode.INVALID_LINK.getMessage());
    }

    @Test
    void 인스타그램_주소가_아니면_예외가_발생한다() {
        // given
        String url = "https://www.tiktok.com/@someone/video/123";

        // when & then
        assertThatThrownBy(() -> new InstagramUrl(url))
                .isInstanceOf(MediaException.class)
                .hasMessage(MediaErrorCode.UNSUPPORTED_LINK.getMessage());
    }

    @Test
    void https_외의_스킴이면_예외가_발생한다() {
        // given
        String url = "ftp://www.instagram.com/reel/DcVaTEdRMyP/";

        // when & then
        assertThatThrownBy(() -> new InstagramUrl(url))
                .isInstanceOf(MediaException.class)
                .hasMessage(MediaErrorCode.UNSUPPORTED_LINK.getMessage());
    }

    @Test
    void 주소_형식이_깨졌으면_예외가_발생한다() {
        // given
        String url = "https://www.instagram.com/reel/ ABC /";

        // when & then
        assertThatThrownBy(() -> new InstagramUrl(url))
                .isInstanceOf(MediaException.class)
                .hasMessage(MediaErrorCode.INVALID_LINK.getMessage());
    }

    @Test
    void 게시물_식별자_형식이_틀리면_예외가_발생한다() {
        // given
        String url = "https://www.instagram.com/reel/invalid.shortcode/";

        // when & then
        assertThatThrownBy(() -> new InstagramUrl(url))
                .isInstanceOf(MediaException.class)
                .hasMessage(MediaErrorCode.INVALID_LINK.getMessage());
    }

    @Test
    void 프로필_주소면_예외가_발생한다() {
        // given
        String url = "https://www.instagram.com/trendspot.mag/";

        // when & then
        assertThatThrownBy(() -> new InstagramUrl(url))
                .isInstanceOf(MediaException.class)
                .hasMessage(MediaErrorCode.UNSUPPORTED_LINK.getMessage());
    }

    @Test
    void 복수형_reels_경로면_예외가_발생한다() {
        // given
        String url = "https://www.instagram.com/media/Dcx0WFJtLfb/";

        // when & then
        assertThatThrownBy(() -> new InstagramUrl(url))
                .isInstanceOf(MediaException.class)
                .hasMessage(MediaErrorCode.UNSUPPORTED_LINK.getMessage());
    }

    @Test
    void 계정명이_낀_주소면_예외가_발생한다() {
        // given
        String url = "https://www.instagram.com/trendspot.mag/p/DPP0xjkEoi3/";

        // when & then
        assertThatThrownBy(() -> new InstagramUrl(url))
                .isInstanceOf(MediaException.class)
                .hasMessage(MediaErrorCode.UNSUPPORTED_LINK.getMessage());
    }

    @Test
    void 같은_shortcode면_경로가_달라도_동등하다() {
        // given
        InstagramUrl reelForm = new InstagramUrl("https://www.instagram.com/reel/DcVaTEdRMyP/");
        InstagramUrl postForm = new InstagramUrl("https://www.instagram.com/p/DcVaTEdRMyP/");

        // when & then
        assertThat(reelForm)
                .isEqualTo(postForm);
    }
}
