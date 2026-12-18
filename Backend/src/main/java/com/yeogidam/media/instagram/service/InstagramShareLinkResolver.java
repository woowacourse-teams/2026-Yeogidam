package com.yeogidam.media.instagram.service;

import com.yeogidam.media.instagram.domain.InstagramShareLink;
import com.yeogidam.media.instagram.domain.InstagramUrl;

/** /share/ 주소가 가리키는 원래 게시물 주소를 알아낸다. */
public interface InstagramShareLinkResolver {

    InstagramUrl resolve(InstagramShareLink shareLink);
}
