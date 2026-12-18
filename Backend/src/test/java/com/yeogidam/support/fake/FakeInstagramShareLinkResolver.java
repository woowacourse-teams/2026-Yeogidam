package com.yeogidam.support.fake;

import com.yeogidam.media.exception.MediaErrorCode;
import com.yeogidam.media.exception.MediaException;
import com.yeogidam.media.instagram.domain.InstagramShareLink;
import com.yeogidam.media.instagram.domain.InstagramUrl;
import com.yeogidam.media.instagram.service.InstagramShareLinkResolver;
import java.net.URI;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * 인스타그램에 요청하지 않고, 테스트가 정한 원래 게시물 주소나 실패를 돌려준다.
 * 실제 구현은 외부 호출이라 DB 커넥션을 잡은 채 부르면 안 된다. 트랜잭션 안에서 불리면 예외를 던진다.
 */
public class FakeInstagramShareLinkResolver implements InstagramShareLinkResolver {

    private final AtomicReference<String> resolvedUrl = new AtomicReference<>();
    private final AtomicReference<MediaErrorCode> failure = new AtomicReference<>();
    private final AtomicReference<URI> requestedUri = new AtomicReference<>();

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
        requestedUri.set(null);
    }

    /** 마지막으로 확인을 요청받은 공유 링크의 주소. */
    public URI requestedUri() {
        return requestedUri.get();
    }

    @Override
    public InstagramUrl resolve(InstagramShareLink shareLink) {
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new IllegalStateException("공유 링크 확인은 트랜잭션 밖에서 불러야 합니다.");
        }
        requestedUri.set(shareLink.toRequestUri());
        MediaErrorCode errorCode = failure.get();
        if (errorCode != null) {
            throw new MediaException(errorCode);
        }
        return new InstagramUrl(resolvedUrl.get());
    }
}
