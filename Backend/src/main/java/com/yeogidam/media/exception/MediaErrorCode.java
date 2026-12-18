package com.yeogidam.media.exception;

import com.yeogidam.global.exception.ErrorCode;
import org.springframework.http.HttpStatus;

public enum MediaErrorCode implements ErrorCode {

    UNSUPPORTED_LINK(HttpStatus.BAD_REQUEST, "MEDIA400_001", "지원하지 않는 링크입니다."),
    RETRY_ON_SUCCEEDED(HttpStatus.BAD_REQUEST, "MEDIA400_002", "추출에 성공한 게시물은 다시 시도할 수 없습니다."),
    EXTRACTION_ALREADY_FINISHED(HttpStatus.BAD_REQUEST, "MEDIA400_003", "이미 추출이 끝난 게시물입니다."),
    RETRY_WHILE_EXTRACTING(HttpStatus.BAD_REQUEST, "MEDIA400_006", "추출이 진행 중인 게시물은 다시 시도할 수 없습니다."),
    EXTRACTION_NOT_FINISHED(HttpStatus.BAD_REQUEST, "MEDIA400_007", "추출 중인 게시물의 장소 결과는 아직 준비되지 않았습니다."),
    FAILED_EXTRACTION_HAS_NO_PLACES(HttpStatus.BAD_REQUEST, "MEDIA400_008", "추출에 실패한 게시물에는 장소가 없습니다."),
    INVALID_LINK(HttpStatus.BAD_REQUEST, "MEDIA400_010", "올바른 인스타그램 링크 형식이 아닙니다."),
    MISSING_MEDIA_SHORTCODE(HttpStatus.BAD_REQUEST, "MEDIA400_011", "게시물 식별자가 비어 있습니다."),
    MISSING_EXTRACTION_STATE(HttpStatus.BAD_REQUEST, "MEDIA400_012", "추출 상태가 비어 있습니다."),
    INCOMPLETE_CURSOR(HttpStatus.BAD_REQUEST, "MEDIA400_015", "커서의 공유 시각과 ID는 함께 보내야 합니다."),
    RETRY_NOT_ELIGIBLE(HttpStatus.BAD_REQUEST, "MEDIA400_016", "현재 분석 버전에서는 재시도가 불가능합니다."),
    REPORT_WHILE_EXTRACTING(HttpStatus.BAD_REQUEST, "MEDIA400_017", "장소를 분석 중인 공유는 제보할 수 없습니다."),
    EMPTY_SHARED_MEDIA_IDS(HttpStatus.BAD_REQUEST, "MEDIA400_018", "삭제할 게시글이 없습니다."),

    SHARED_MEDIA_NOT_FOUND(HttpStatus.NOT_FOUND, "MEDIA404_002", "존재하지 않는 공유입니다."),

    ALREADY_REPORTED(HttpStatus.CONFLICT, "MEDIA409_001", "이미 제보한 공유입니다."),

    ONBOARDING_MEDIA_NOT_PREPARED(HttpStatus.SERVICE_UNAVAILABLE, "MEDIA503_001", "온보딩 미디어를 찾을 수 없습니다."),
    SHARE_LINK_UNRESOLVED(HttpStatus.SERVICE_UNAVAILABLE, "MEDIA503_002", "공유 링크를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.");

    private final HttpStatus httpStatus;
    private final String code;
    private final String message;

    MediaErrorCode(
            HttpStatus httpStatus,
            String code,
            String message
    ) {
        this.httpStatus = httpStatus;
        this.code = code;
        this.message = message;
    }

    @Override
    public HttpStatus getHttpStatus() {
        return httpStatus;
    }

    @Override
    public String getCode() {
        return code;
    }

    @Override
    public String getMessage() {
        return message;
    }
}
