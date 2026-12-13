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
 */
@Slf4j
@Component
public class RedirectInstagramShareLinkResolver implements InstagramShareLinkResolver {

    private static final String USER_AGENT = "Mozilla/5.0";
    private static final String LOGIN_PATH_PREFIX = "/accounts/login";

    private final RestClient restClient;

    public RedirectInstagramShareLinkResolver(@Qualifier("instagramShareLinkRestClient") RestClient restClient) {
        this.restClient = restClient;
    }

    @Override
    public InstagramUrl resolve(InstagramShareLink shareLink) {
        URI requestUri = shareLink.toRequestUri();
        URI location = requestUri.resolve(readLocation(requestUri));
        if (isLoginPage(location)) {
            log.warn("[공유 링크 확인 실패] 인스타그램이 로그인 페이지로 보냈습니다.");
            throw new MediaException(MediaErrorCode.SHARE_LINK_UNRESOLVED);
        }
        return new InstagramUrl(location.getScheme() + "://" + location.getHost() + location.getPath());
    }

    private URI readLocation(URI requestUri) {
        try {
            return restClient.get()
                    .uri(requestUri)
                    .header(HttpHeaders.USER_AGENT, USER_AGENT)
                    .exchange((request, response) -> toLocation(response));
        } catch (RestClientException exception) {
            log.warn("[공유 링크 확인 실패] 인스타그램 응답을 받지 못했습니다.", exception);
            throw new MediaException(MediaErrorCode.SHARE_LINK_UNRESOLVED);
        }
    }

    private URI toLocation(ClientHttpResponse response) throws IOException {
        HttpStatusCode status = response.getStatusCode();
        String location = response.getHeaders().getFirst(HttpHeaders.LOCATION);
        if (status.is3xxRedirection() && location != null) {
            return parseLocation(location);
        }
        if (status.isSameCodeAs(HttpStatus.NOT_FOUND)) {
            throw new MediaException(MediaErrorCode.UNSUPPORTED_LINK);
        }
        log.warn("[공유 링크 확인 실패] 인스타그램 응답 상태={}", status.value());
        throw new MediaException(MediaErrorCode.SHARE_LINK_UNRESOLVED);
    }

    private URI parseLocation(String location) {
        try {
            return URI.create(location);
        } catch (IllegalArgumentException exception) {
            throw new MediaException(MediaErrorCode.UNSUPPORTED_LINK);
        }
    }

    private boolean isLoginPage(URI location) {
        String path = location.getPath();
        return path != null && path.startsWith(LOGIN_PATH_PREFIX);
    }
}
