package com.yeogidam.media.extraction.infrastructure.loadtest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.yeogidam.media.exception.MediaErrorCode;
import com.yeogidam.media.exception.MediaException;
import com.yeogidam.media.extraction.config.LoadTestProperties;
import com.yeogidam.media.extraction.domain.ExtractionStatus;
import com.yeogidam.media.instagram.domain.InstagramUrl;
import com.yeogidam.media.share.dto.response.ShareResponse;
import com.yeogidam.media.share.service.ShareService;
import java.net.URI;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;

/**
 * 부하 테스트 프록시는 ShareService.createShare의 인자를 리플렉션으로 꺼내 쓴다.
 * 인자 타입이 바뀌어도 컴파일 오류가 나지 않으므로, 프록시를 거친 호출을 여기서 직접 확인한다.
 */
class LoadTestShareValidationTest {

    private static final Long ALLOWED_MEMBER_ID = 1L;
    private static final Long OTHER_MEMBER_ID = 2L;
    private static final Long SHARED_MEDIA_ID = 10L;
    private static final InstagramUrl ORDINARY_URL = new InstagramUrl("https://www.instagram.com/reel/DcVaTEdRMyP/");
    private static final InstagramUrl DEDICATED_URL = new InstagramUrl("https://www.instagram.com/reel/ydlt_test_01/");

    private AnnotationConfigApplicationContext context;
    private ShareService shareService;

    @BeforeEach
    void setUp() {
        context = new AnnotationConfigApplicationContext();
        context.registerBean(LoadTestRoutingPolicy.class, () -> new LoadTestRoutingPolicy(
                new LoadTestProperties(URI.create("http://localhost"), "fake-key", "ydlt_test_",
                        Set.of(ALLOWED_MEMBER_ID)), null));
        context.registerBean(LoadTestBeanPostProcessor.class,
                () -> new LoadTestBeanPostProcessor(context.getBeanFactory()));
        context.registerBean(ShareService.class, StubShareService::new);
        context.refresh();
        shareService = context.getBean(ShareService.class);
    }

    @AfterEach
    void tearDown() {
        context.close();
    }

    @Test
    void 전용이_아닌_게시물의_공유는_그대로_접수한다() {
        // when
        ShareResponse response = shareService.createShare(OTHER_MEMBER_ID, ORDINARY_URL);

        // then
        assertThat(response.sharedMediaId()).isEqualTo(SHARED_MEDIA_ID);
    }

    @Test
    void 허용된_회원이_전용_게시물을_공유하면_접수한다() {
        // when
        ShareResponse response = shareService.createShare(ALLOWED_MEMBER_ID, DEDICATED_URL);

        // then
        assertThat(response.sharedMediaId()).isEqualTo(SHARED_MEDIA_ID);
    }

    @Test
    void 허용되지_않은_회원이_전용_게시물을_공유하면_예외가_발생한다() {
        // when & then
        assertThatThrownBy(() -> shareService.createShare(OTHER_MEMBER_ID, DEDICATED_URL))
                .isInstanceOf(MediaException.class)
                .hasMessage(MediaErrorCode.UNSUPPORTED_LINK.getMessage());
    }

    // 프록시가 이 클래스를 상속해 만들어지므로 클래스와 생성자를 private으로 두지 않는다.
    static class StubShareService extends ShareService {

        StubShareService() {
            super(null, null, null, null, null, null, null, null);
        }

        @Override
        public ShareResponse createShare(Long memberId, InstagramUrl instagramUrl) {
            return new ShareResponse(SHARED_MEDIA_ID, ExtractionStatus.EXTRACTING.name());
        }
    }
}
