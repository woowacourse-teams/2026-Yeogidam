package com.yeogidam.media.instagram.domain;

import com.yeogidam.media.exception.MediaErrorCode;
import com.yeogidam.media.exception.MediaException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.Getter;

/**
 * 사용자가 공유한 인스타그램 URL. 받은 원본(사실)을 그대로 보관하고 shortcode(해석)를 추출한다.
 * 원본은 실패 미디어의 "원본 릴스로 이동"과 재처리의 근거, shortcode는 동등성과 재사용의 키다.
 * /reels/ 주소만 예외로 /reel/ 주소로 바꿔 보관한다. /reels/ 주소로는 로그인 없이 게시물 페이지를 열 수 없기 때문이다.
 */
@Getter
public class InstagramUrl {

    private static final Pattern MEDIA_PATH_PATTERN = Pattern.compile("^/(p|reel|reels)/([^/]+)/?$");
    private static final String REEL_PATH_PREFIX = "/reel/";
    private static final String REELS_SEGMENT = "reels";
    private static final String REEL_URL_FORMAT = "https://www.instagram.com/reel/%s/";

    private final String sharedUrl;
    private final MediaShortcode mediaShortcode;

    public InstagramUrl(String value) {
        Matcher mediaPath = matchMediaPath(new InstagramUri(value));

        this.mediaShortcode = new MediaShortcode(mediaPath.group(2));
        this.sharedUrl = toSharedUrl(value, mediaPath.group(1));
    }

    public boolean isReel() {
        return new InstagramUri(sharedUrl).getPath().startsWith(REEL_PATH_PREFIX);
    }

    private Matcher matchMediaPath(InstagramUri uri) {
        Matcher matcher = MEDIA_PATH_PATTERN.matcher(uri.getPath());
        if (!matcher.matches()) {
            throw new MediaException(MediaErrorCode.UNSUPPORTED_LINK);
        }
        return matcher;
    }

    private String toSharedUrl(String value, String mediaSegment) {
        if (!REELS_SEGMENT.equals(mediaSegment)) {
            return value;
        }
        return REEL_URL_FORMAT.formatted(mediaShortcode.value());
    }

    // 동등성은 게시물 정체성인 shortcode만 본다. 받은 원본(sharedUrl)은 동등성에서 제외한다.
    @Override
    public boolean equals(Object other) {
        return other instanceof InstagramUrl that && mediaShortcode.equals(that.mediaShortcode);
    }

    @Override
    public int hashCode() {
        return mediaShortcode.hashCode();
    }

    @Override
    public String toString() {
        return mediaShortcode.value();
    }
}
