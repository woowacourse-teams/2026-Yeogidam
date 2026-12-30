package com.yeogidam.media.extraction.eval;

import com.yeogidam.media.extraction.config.ExtractionConfig;
import com.yeogidam.media.extraction.config.GeminiProperties;
import com.yeogidam.media.extraction.config.GooglePlacesProperties;
import com.yeogidam.media.extraction.config.KakaoLocalProperties;
import com.yeogidam.media.extraction.domain.PlaceSearchHint;
import com.yeogidam.media.extraction.infrastructure.GeminiFileClient;
import com.yeogidam.media.extraction.infrastructure.GeminiPlaceSearchHintExtractor;
import com.yeogidam.media.extraction.infrastructure.GoogleDomesticPlaceSearcher;
import com.yeogidam.media.extraction.infrastructure.GoogleOverseasPlaceSearcher;
import com.yeogidam.media.extraction.infrastructure.GooglePlacesClient;
import com.yeogidam.media.extraction.infrastructure.KakaoDomesticPlaceSearcher;
import com.yeogidam.media.extraction.infrastructure.KakaoLocalClient;
import com.yeogidam.media.extraction.infrastructure.SearchAreaFinder;
import com.yeogidam.media.extraction.service.PlaceSearchRouter;
import com.yeogidam.media.instagram.config.InstagramConfig;
import com.yeogidam.media.instagram.domain.InstagramUrl;
import com.yeogidam.media.instagram.domain.MediaMetadataWithUrl;
import com.yeogidam.media.instagram.infrastructure.InstagramMediaDownloader;
import com.yeogidam.media.instagram.infrastructure.InstagramMediaHtmlReader;
import com.yeogidam.media.instagram.infrastructure.InstagramMediaSourceReader;
import com.yeogidam.place.domain.Place;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

/**
 * 평가에서 게시물 한 건을 운영 인프라 클래스로 돌린다.
 * 인스타그램 페이지 읽기, Gemini 추출, 나라별 검색(카카오, Google)을 운영과 같은 클래스와 설정으로 부르고,
 * MediaExtractionPipeline과 같은 순서(캡션 → 단서 0건이거나 지도 0건이면 캡션과 영상, 사진)로 고른다.
 * DB와 S3 저장은 제외하고, Gemini 분석 요청에는 평가 전용 5초 간격을 적용한다.
 */
@RequiredArgsConstructor
class EvalPipeline {

    private static final String MEDIA_ANALYSIS_AUTHOR = "with_sol_mate";
    private static final String STAGE_OK = "ok";
    private static final String STAGE_NO_HINT = "추출 0건";
    private static final String STAGE_NO_PLACE = "카카오 0건";
    private static final String STAGE_FETCH_FAILED = "수집 실패: ";
    private static final String STAGE_PROCESSING_FAILED = "처리 실패: ";
    private static final String PATH_NONE = "-";
    private static final String PATH_CAPTION = "캡션";
    private static final String PATH_MEDIA = "첨부";

    private final InstagramMediaHtmlReader reader;
    private final GeminiPlaceSearchHintExtractor extractor;
    private final PlaceSearchRouter searcher;

    /** .env와 환경변수를 합쳐 읽는다. 쉼표로 이은 여러 파일을 차례로 덮어쓴다. */
    static Map<String, String> readEnv(String envFiles) throws IOException {
        Map<String, String> env = new LinkedHashMap<>(System.getenv());
        for (String envFile : envFiles.split(",")) {
            Path path = Path.of(envFile.strip());
            if (!Files.exists(path)) {
                continue;
            }
            putAll(env, Files.readAllLines(path));
        }
        return env;
    }

    private static void putAll(Map<String, String> env, List<String> lines) {
        for (String line : lines) {
            int separator = line.indexOf('=');
            if (line.isBlank() || line.startsWith("#") || separator < 0) {
                continue;
            }
            env.put(line.substring(0, separator).trim(), line.substring(separator + 1).trim().replaceAll("^\"|\"$", ""));
        }
    }

    static boolean canRunWith(Map<String, String> env) {
        return env.containsKey("GEMINI_API_KEY") && env.containsKey("KAKAO_CLIENT_ID");
    }

    static EvalPipeline from(Map<String, String> env) {
        InstagramMediaHtmlReader reader = new InstagramMediaHtmlReader(
                new InstagramConfig().instagramRestClient(RestClient.builder()));
        ExtractionConfig extractionConfig = new ExtractionConfig();
        JsonMapper jsonMapper = JsonMapper.builder().build();
        List<String> fallbackApiKeys = splitKeys(env.getOrDefault("GEMINI_API_KEY_FALLBACKS", ""));
        GeminiEvalRequestLimiter requestLimiter = new GeminiEvalRequestLimiter();
        RestClient instagramMediaRestClient = extractionConfig.instagramMediaRestClient(
                RestClient.builder(), extractionConfig.instagramMediaHttpClient());
        RestClient geminiMediaRestClient = extractionConfig.geminiMediaRestClient(
                RestClient.builder().requestInterceptor(requestLimiter), extractionConfig.geminiMediaHttpClient());
        GeminiPlaceSearchHintExtractor extractor = new GeminiPlaceSearchHintExtractor(
                extractionConfig.geminiRestClient(RestClient.builder().requestInterceptor(requestLimiter)),
                new GeminiProperties(env.get("GEMINI_API_KEY"), env.get("GEMINI_MODEL"), fallbackApiKeys),
                jsonMapper,
                Clock.systemUTC(),
                geminiMediaRestClient,
                new InstagramMediaDownloader(new InstagramMediaSourceReader(instagramMediaRestClient, jsonMapper),
                        instagramMediaRestClient),
                new GeminiFileClient(geminiMediaRestClient));
        // 운영처럼 나라 코드로 카카오와 Google을 나누고 카카오가 0건인 국내 단서는 Google에서 한 번 더 찾아서,
        // 국내 가게에 해외 나라 코드가 붙어 장소를 잃는 일과 Google이 다른 국내 가게를 붙이는 일도 점수에 나타나게 한다.
        GooglePlacesClient googlePlacesClient = new GooglePlacesClient(
                extractionConfig.googlePlacesRestClient(RestClient.builder()),
                new GooglePlacesProperties(env.get("GOOGLE_PLACES_API_KEY")));
        KakaoLocalClient kakaoLocalClient = new KakaoLocalClient(
                extractionConfig.kakaoLocalRestClient(RestClient.builder()),
                new KakaoLocalProperties(env.get("KAKAO_CLIENT_ID")));
        SearchAreaFinder areaFinder = new SearchAreaFinder(kakaoLocalClient);
        PlaceSearchRouter searcher = new PlaceSearchRouter(
                new KakaoDomesticPlaceSearcher(kakaoLocalClient, areaFinder),
                new GoogleOverseasPlaceSearcher(googlePlacesClient),
                new GoogleDomesticPlaceSearcher(googlePlacesClient, areaFinder));
        System.out.println("Gemini key: 먼저 부르는 key 1개, 막히면 넘기는 결제 key " + fallbackApiKeys.size() + "개");
        return new EvalPipeline(reader, extractor, searcher);
    }

    private static List<String> splitKeys(String value) {
        return Arrays.stream(value.split(","))
                .map(String::strip)
                .filter(key -> !key.isEmpty())
                .toList();
    }

    /** 원인 예외까지 메시지를 이어 붙인다. 운영 예외 메시지만으로는 어느 호출이 왜 실패했는지 모른다. */
    private static String describe(Throwable exception) {
        StringBuilder text = new StringBuilder(messageOf(exception));
        for (Throwable cause = exception.getCause(); cause != null; cause = cause.getCause()) {
            text.append(" <- ").append(messageOf(cause));
        }
        return text.toString();
    }

    private static String messageOf(Throwable exception) {
        if (exception.getMessage() == null) {
            return exception.getClass().getSimpleName();
        }
        return exception.getMessage();
    }

    // MediaExtractionPipeline.findPlacesFromCaptionThenMedia와 같은 순서로 돌린다
    PipelineRun run(String postUrl) {
        InstagramUrl url = new InstagramUrl(postUrl);
        MediaMetadataWithUrl metadata;
        try {
            metadata = reader.read(url);
        } catch (RuntimeException exception) {
            return PipelineRun.fetchFailed(describe(exception));
        }
        String caption = metadata.caption();
        if (caption == null || caption.isBlank()) {
            // 운영의 InstagramMetadataService는 캡션이 없으면 CONTENT_UNAVAILABLE로 실패시킨다
            return PipelineRun.fetchFailed("캡션 없음");
        }
        // 지정 작성자는 운영에서 캡션 단계를 건너뛰고 바로 첨부를 읽는다
        if (MEDIA_ANALYSIS_AUTHOR.equals(metadata.author())) {
            return runMedia(caption, url, List.of(), PATH_MEDIA);
        }
        return runCaptionThenMedia(caption, url);
    }

    private PipelineRun runCaptionThenMedia(String caption, InstagramUrl url) {
        List<PlaceSearchHint> captionHints = List.of();
        try {
            captionHints = extractor.extract(caption).places();
            List<Place> places = findPlaces(captionHints);
            if (!places.isEmpty()) {
                return PipelineRun.of(captionHints, places, PATH_CAPTION);
            }
        } catch (RuntimeException exception) {
            return PipelineRun.processingFailed(captionHints, describe(exception), PATH_CAPTION);
        }
        return runMedia(caption, url, captionHints, mediaPathAfter(captionHints));
    }

    private PipelineRun runMedia(
            String caption,
            InstagramUrl url,
            List<PlaceSearchHint> captionHints,
            String path
    ) {
        try {
            List<PlaceSearchHint> hints = extractor.extractFile(caption, url).places();
            return PipelineRun.of(hints, findPlaces(hints), path);
        } catch (RuntimeException exception) {
            return PipelineRun.processingFailed(captionHints, describe(exception), path);
        }
    }

    private String mediaPathAfter(List<PlaceSearchHint> captionHints) {
        if (captionHints.isEmpty()) {
            return "캡션→첨부";
        }
        return "캡션→카카오0건→첨부";
    }

    /** MediaExtractionPipeline.findPlaces와 같다. 단서마다 나라별로 검색하고 외부 장소 ID로 중복을 뺀다. */
    private List<Place> findPlaces(List<PlaceSearchHint> hints) {
        Map<String, Place> placesByExternalId = new LinkedHashMap<>();
        for (PlaceSearchHint hint : hints) {
            for (Place place : searcher.search(hint)) {
                placesByExternalId.putIfAbsent(place.externalSource().placeId(), place);
            }
        }
        return List.copyOf(placesByExternalId.values());
    }

    /** 게시물 한 건을 돌린 결과. stage는 어디까지 갔는지, path는 캡션과 첨부 중 무엇을 읽었는지다. */
    record PipelineRun(
            List<PlaceSearchHint> hints,
            List<Place> places,
            String stage,
            String path
    ) {

        static PipelineRun of(
                List<PlaceSearchHint> hints,
                List<Place> places,
                String path
        ) {
            if (hints.isEmpty()) {
                return new PipelineRun(hints, places, STAGE_NO_HINT, path);
            }
            if (places.isEmpty()) {
                return new PipelineRun(hints, places, STAGE_NO_PLACE, path);
            }
            return new PipelineRun(hints, places, STAGE_OK, path);
        }

        static PipelineRun fetchFailed(String reason) {
            return new PipelineRun(List.of(), List.of(), STAGE_FETCH_FAILED + reason, PATH_NONE);
        }

        static PipelineRun processingFailed(
                List<PlaceSearchHint> hints,
                String reason,
                String path
        ) {
            return new PipelineRun(hints, List.of(), STAGE_PROCESSING_FAILED + reason, path);
        }

        boolean isFailed() {
            return stage.startsWith(STAGE_FETCH_FAILED) || stage.startsWith(STAGE_PROCESSING_FAILED);
        }
    }
}
