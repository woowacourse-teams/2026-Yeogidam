package com.yeogidam.media.share.service;

import com.yeogidam.media.instagram.domain.InstagramShareLink;
import com.yeogidam.media.instagram.domain.InstagramUrl;
import com.yeogidam.media.instagram.service.InstagramShareLinkResolver;
import com.yeogidam.media.share.dto.request.ShareRequest;
import com.yeogidam.media.share.dto.response.ShareResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * 받은 링크를 게시물 주소로 확정한 뒤 공유를 접수한다.
 * /share/ 주소는 인스타그램에 요청해야 게시물을 알 수 있다. 이 외부 호출 동안 DB 커넥션을 잡지 않도록
 * 트랜잭션 없이 주소를 먼저 확정하고, 그다음 ShareService의 공유 트랜잭션을 시작한다.
 */
@Service
@RequiredArgsConstructor
public class ShareCreationService {

    private final ShareService shareService;
    private final InstagramShareLinkResolver instagramShareLinkResolver;

    public ShareResponse createShare(Long memberId, ShareRequest request) {
        InstagramUrl instagramUrl = toInstagramUrl(request.instagramUrl());
        return shareService.createShare(memberId, instagramUrl);
    }

    private InstagramUrl toInstagramUrl(String rawUrl) {
        if (InstagramShareLink.isSharePath(rawUrl)) {
            return instagramShareLinkResolver.resolve(new InstagramShareLink(rawUrl));
        }
        return new InstagramUrl(rawUrl);
    }
}
