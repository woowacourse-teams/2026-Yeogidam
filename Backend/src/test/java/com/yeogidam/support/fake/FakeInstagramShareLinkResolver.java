package com.yeogidam.support.fake;

import com.yeogidam.media.exception.MediaErrorCode;
import com.yeogidam.media.exception.MediaException;
import com.yeogidam.media.instagram.domain.InstagramShareLink;
import com.yeogidam.media.instagram.domain.InstagramUrl;
import com.yeogidam.media.instagram.service.InstagramShareLinkResolver;
import java.util.concurrent.atomic.AtomicReference;

/** 인스타그램에 요청하지 않고, 테스트가 정한 원래 게시물 주소나 실패를 돌려준다. */
public class FakeInstagramShareLinkResolver implements InstagramShareLinkResolver {

    private final AtomicReference<String> resolvedUrl = new AtomicReference<>();
    private final AtomicReference<MediaErrorCode> failure = new AtomicReference<>();

    public void respondWith(String instagramUrl) {
        resolvedUrl.set(instagramUrl);
        failure.set(null);
    }

    public void failWith(MediaErrorCode errorCode) {
        failure.set(errorCode);
    }

    public void reset() {
        resolvedUrl.set(null);
        failure.set(null);
    }

    @Override
    public InstagramUrl resolve(InstagramShareLink shareLink) {
        MediaErrorCode errorCode = failure.get();
        if (errorCode != null) {
            throw new MediaException(errorCode);
        }
        return new InstagramUrl(resolvedUrl.get());
    }
}
