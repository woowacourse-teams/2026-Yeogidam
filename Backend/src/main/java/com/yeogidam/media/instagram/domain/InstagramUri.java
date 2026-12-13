package com.yeogidam.media.instagram.domain;

import com.yeogidam.media.exception.MediaErrorCode;
import com.yeogidam.media.exception.MediaException;
import java.net.URI;

/** 받은 문자열이 https 인스타그램 주소인지 확인하고 경로를 내준다. 경로의 뜻은 쓰는 쪽이 해석한다. */
final class InstagramUri {

    private static final String INSTAGRAM_HOST = "instagram.com";
    private static final String INSTAGRAM_WWW_HOST = "www.instagram.com";

    private final URI uri;

    InstagramUri(String value) {
        validateNotBlank(value);

        URI uri = parse(value);
        validateScheme(uri);
        validateHost(uri);
        validatePath(uri);

        this.uri = uri;
    }

    private void validateNotBlank(String value) {
        if (value == null || value.isBlank()) {
            throw new MediaException(MediaErrorCode.INVALID_LINK);
        }
    }

    private URI parse(String value) {
        try {
            return URI.create(value.trim());
        } catch (IllegalArgumentException exception) {
            throw new MediaException(MediaErrorCode.INVALID_LINK);
        }
    }

    private void validateScheme(URI uri) {
        if (uri.getScheme() == null) {
            throw new MediaException(MediaErrorCode.INVALID_LINK);
        }
        if (!"https".equalsIgnoreCase(uri.getScheme())) {
            throw new MediaException(MediaErrorCode.UNSUPPORTED_LINK);
        }
    }

    private void validateHost(URI uri) {
        String host = uri.getHost();
        if (host == null) {
            throw new MediaException(MediaErrorCode.INVALID_LINK);
        }
        if (INSTAGRAM_HOST.equalsIgnoreCase(host)) {
            return;
        }

        if (INSTAGRAM_WWW_HOST.equalsIgnoreCase(host)) {
            return;
        }

        throw new MediaException(MediaErrorCode.UNSUPPORTED_LINK);
    }

    private void validatePath(URI uri) {
        if (uri.getPath() == null) {
            throw new MediaException(MediaErrorCode.INVALID_LINK);
        }
    }

    String getPath() {
        return uri.getPath();
    }
}
