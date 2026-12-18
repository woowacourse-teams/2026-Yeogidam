package com.yeogidam.media.instagram.domain;

import com.yeogidam.media.exception.MediaErrorCode;
import com.yeogidam.media.exception.MediaException;
import java.net.URI;
import java.util.regex.Pattern;

/**
 * 인스타그램이 공유할 때 만들어 주는 /share/ 주소. 경로의 값은 게시물 shortcode가 아닌 임시 코드라서
 * 인스타그램에 한 번 요청해야 원래 게시물 주소를 알 수 있다.
 */
public class InstagramShareLink {

    private static final String SHARE_PATH_PREFIX = "/share/";
    private static final String TOKEN = "[A-Za-z0-9_-]+";
    // 종류(p, reel)가 있으면 그 뒤에 임시 코드가 꼭 있어야 한다. 종류만 있는 /share/reel/ 을 임시 코드로 읽지 않는다.
    private static final Pattern SHARE_PATH_PATTERN = Pattern.compile(
            "^/share/(?:(?:p|reel)/" + TOKEN + "|(?!(?:p|reel)/?$)" + TOKEN + ")/?$");
    private static final String INSTAGRAM_ORIGIN = "https://www.instagram.com";

    private final String path;

    public InstagramShareLink(String value) {
        String path = new InstagramUri(value).getPath();
        validateSharePath(path);

        this.path = path;
    }

    /** 형식이 깨진 주소는 공유 링크로 보지 않는다. 그 주소의 오류는 InstagramUrl이 기존 규칙대로 알린다. */
    public static boolean isSharePath(String value) {
        if (value == null) {
            return false;
        }
        try {
            String path = URI.create(value.trim()).getPath();
            return path != null && path.startsWith(SHARE_PATH_PREFIX);
        } catch (IllegalArgumentException exception) {
            return false;
        }
    }

    private void validateSharePath(String path) {
        if (!SHARE_PATH_PATTERN.matcher(path).matches()) {
            throw new MediaException(MediaErrorCode.UNSUPPORTED_LINK);
        }
    }

    /** 받은 주소의 호스트와 쿼리스트링은 쓰지 않고, 검증한 경로만 인스타그램 주소에 붙여 요청한다. */
    public URI toRequestUri() {
        return URI.create(INSTAGRAM_ORIGIN + path);
    }
}
