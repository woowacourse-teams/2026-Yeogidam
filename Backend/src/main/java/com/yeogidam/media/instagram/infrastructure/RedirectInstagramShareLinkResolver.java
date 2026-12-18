package com.yeogidam.media.instagram.infrastructure;

import com.yeogidam.media.exception.MediaErrorCode;
import com.yeogidam.media.exception.MediaException;
import com.yeogidam.media.instagram.domain.InstagramShareLink;
import com.yeogidam.media.instagram.domain.InstagramUrl;
import com.yeogidam.media.instagram.service.InstagramShareLinkResolver;
import java.io.IOException;
import java.net.URI;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.client.ClientHttpResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * /share/ 주소를 한 번 요청해 첫 응답(302)의 Location에서 원래 게시물 주소를 읽는다.
 * 리다이렉트를 따라가지 않는다. Location이 릴스나 게시물 주소인지는 InstagramUrl이 검증한다.
 * 스토리도 /share/{임시코드} 모양으로 공유되므로 Location이 스토리 주소면 지원하지 않는 링크로 거절한다.
 * 그 밖에 Location이 게시물이 아니면(로그인, 다른 사이트 등) 인스타그램 응답의 이상으로 보고 확인 실패로 알린다.
 */
@Slf4j
@Component
public class RedirectInstagramShareLinkResolver implements InstagramShareLinkResolver {

    // 실제 브라우저 값(Chrome, Firefox 등)으로 바꾸면 안 된다. 인스타그램이 정상 링크에도 302 대신 200을 줘서
    // 모든 /share/ 공유가 지원하지 않는 링크로 거절된다. 값을 비우면 다른 사이트로 보낸다. (2026-12-17 확인)
    private static final String USER_AGENT = "Mozilla/5.0";
    private static final String STORY_PATH_PREFIX = "/stories/";

    private final RestClient restClient;

    public RedirectInstagramShareLinkResolver(@Qualifier("instagramShareLinkRestClient") RestClient restClient) {
        this.restClient = restClient;
    }

    @Override
    public InstagramUrl resolve(InstagramShareLink shareLink) {
        URI requestUri = shareLink.toRequestUri();
        URI location = requestUri.resolve(readLocation(shareLink, requestUri));
        String locationWithoutQuery = location.getHost() + location.getPath();
        if (isStory(location)) {
            throw new MediaException(MediaErrorCode.UNSUPPORTED_LINK);
        }
        try {
            return new InstagramUrl(location.getScheme() + "://" + locationWithoutQuery);
        } catch (MediaException exception) {
            log.warn("[공유 링크 확인 실패] 인스타그램이 게시물이 아닌 곳으로 보냈습니다. 경로={}, Location={}",
                    requestUri.getPath(), locationWithoutQuery);
            throw new MediaException(MediaErrorCode.SHARE_LINK_UNRESOLVED);
        }
    }

    private boolean isStory(URI location) {
        String path = location.getPath();
        return path != null && path.startsWith(STORY_PATH_PREFIX);
    }

    private URI readLocation(InstagramShareLink shareLink, URI requestUri) {
        try {
            return restClient.get()
                    .uri(requestUri)
                    .header(HttpHeaders.USER_AGENT, USER_AGENT)
                    .exchange((request, response) -> toLocation(shareLink, response));
        } catch (RestClientException exception) {
            log.warn("[공유 링크 확인 실패] 인스타그램 응답을 받지 못했습니다.", exception);
            throw new MediaException(MediaErrorCode.SHARE_LINK_UNRESOLVED);
        }
    }

    private URI toLocation(InstagramShareLink shareLink, ClientHttpResponse response) throws IOException {
        HttpStatusCode status = response.getStatusCode();
        String location = response.getHeaders().getFirst(HttpHeaders.LOCATION);
        if (status.is3xxRedirection() && location != null) {
            return parseLocation(location);
        }
        if (status.isSameCodeAs(HttpStatus.NOT_FOUND)) {
            throw new MediaException(MediaErrorCode.UNSUPPORTED_LINK);
        }
        // 인스타그램은 없는 공유 링크에 404가 아닌 200을 준다. 본문으로는 정상 링크와 구분할 수 없다.
        // 나중에 같은 주소로 다시 요청해 원인을 가릴 수 있게 쿼리스트링을 뺀 경로를 남긴다.
        if (status.isSameCodeAs(HttpStatus.OK)) {
            log.warn("[공유 링크 확인 실패] 인스타그램이 주소를 알려 주지 않았습니다(200). 경로={}",
                    shareLink.toRequestUri().getPath());
            throw new MediaException(MediaErrorCode.UNSUPPORTED_LINK);
        }
        log.warn("[공유 링크 확인 실패] 인스타그램 응답 상태={}", status.value());
        throw new MediaException(MediaErrorCode.SHARE_LINK_UNRESOLVED);
    }

    private URI parseLocation(String location) {
        try {
            return URI.create(location);
        } catch (IllegalArgumentException exception) {
            log.warn("[공유 링크 확인 실패] 인스타그램이 준 Location을 읽을 수 없습니다.");
            throw new MediaException(MediaErrorCode.SHARE_LINK_UNRESOLVED);
        }
    }
}
