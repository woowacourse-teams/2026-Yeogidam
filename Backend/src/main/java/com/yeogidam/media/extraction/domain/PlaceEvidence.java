package com.yeogidam.media.extraction.domain;

/** 게시물이 장소를 소개한다고 판단한 근거 문구와 그 문구를 읽은 곳. */
public record PlaceEvidence(Source source, String text) {

    public enum Source {
        CAPTION,
        VIDEO,
        IMAGE
    }
}
