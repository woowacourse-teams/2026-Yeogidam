package com.yeogidam.media.extraction.infrastructure;

import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Gemini가 작성자 계정과 본문을 섞어 읽지 않도록 게시물을 항목별로 나눈 입력. */
record GeminiPostInput(
        String authorUsername,
        String body,
        List<String> hashtags
) {

    // 인스타그램 메타 태그는 '1,340 likes, 13 comments - 계정 on November 18, 2026: "본문".' 모양으로 본문을 감싼다.
    // 작성자 계정은 이 머리말에서 읽는다.
    private static final Pattern WRAPPED_BODY = Pattern.compile(
            "^(?:[^\"\\n]*\\s)?([A-Za-z0-9._]+) (?:on|-) "
                    + "[A-Z][a-z]+ \\d{1,2}, \\d{4}\\s*:\\s*\"(.*)\"\\.?\\s*$", Pattern.DOTALL);

    private static final Pattern HASHTAG = Pattern.compile("#([\\p{L}\\p{N}_]+)");

    static GeminiPostInput from(String caption) {
        Matcher matcher = WRAPPED_BODY.matcher(caption);
        if (matcher.matches()) {
            return of(matcher.group(1), matcher.group(2));
        }
        return of(null, caption);
    }

    private static GeminiPostInput of(String authorUsername, String body) {
        return new GeminiPostInput(authorUsername, body, findAll(HASHTAG, body));
    }

    private static List<String> findAll(Pattern pattern, String text) {
        return pattern.matcher(text)
                .results()
                .map(result -> result.group(1))
                .distinct()
                .toList();
    }
}
