import {
  buildShareExtractionCapture,
  isShareExtractionEventName,
} from '../src/analytics/placeExtractionEvents';

describe('native share event forwarding', () => {
  it('uses the logged-in user identity while retaining the share ID and dropping unexpected properties', () => {
    const payload = buildShareExtractionCapture({
      uuid: '8fabf1e1-535c-4e1f-9f50-1355be11623a',
      name: 'extraction_request_finished',
      share_id: 'share-123',
      distinct_id: 'tester-user-123',
      occurred_at: Date.UTC(2026, 9, 2, 0, 0, 0),
      properties: {
        platform: 'ios',
        release: '1.1.0',
        environment: 'production',
        installation_id: 'install-123',
        outcome: 'request_failed',
        failure_type: 'timeout',
        response_status: 504,
        content_id: 'content-456',
        reel_id: 'legacy-id',
        instagram_url: 'https://example.invalid/private',
      },
    });

    expect(payload).toEqual({
      uuid: '8fabf1e1-535c-4e1f-9f50-1355be11623a',
      event: 'extraction_request_finished',
      distinct_id: 'tester-user-123',
      timestamp: '2026-10-02T00:00:00.000Z',
      properties: {
        platform: 'ios',
        release: '1.1.0',
        environment: 'production',
        installation_id: 'install-123',
        outcome: 'request_failed',
        failure_type: 'timeout',
        response_status: 504,
        content_id: 'content-456',
        share_id: 'share-123',
      },
    });
  });

  it('labels older queued events without an environment when the app forwards them', () => {
    const payload = buildShareExtractionCapture({
      name: 'reel_share_received',
      share_id: 'share-older',
      occurred_at: Date.UTC(2026, 9, 2),
      properties: {platform: 'android', release: '1.1.0', installation_id: 'install-anonymous'},
    });

    expect(payload.distinct_id).toBe('share-older');
    expect(payload.properties.environment).toBe('development');
    expect(payload.properties).toMatchObject({installation_id: 'install-anonymous'});
    expect(payload.properties.$process_person_profile).toBe(false);
  });

  it('forwards the outcome the share screen showed with only its allowed properties', () => {
    expect(isShareExtractionEventName('reel_share_outcome_viewed')).toBe(true);

    const payload = buildShareExtractionCapture({
      name: 'reel_share_outcome_viewed',
      share_id: 'share-789',
      occurred_at: Date.UTC(2026, 9, 14),
      properties: {
        platform: 'android',
        release: '1.2.0',
        outcome: 'login_required',
        reason: 'no_session',
        feedback_type: 'received',
        instagram_url: 'https://example.invalid/private',
      },
    });

    expect(payload.properties).toMatchObject({
      outcome: 'login_required',
      reason: 'no_session',
      share_id: 'share-789',
    });
    expect(payload.properties).not.toHaveProperty('feedback_type');
    expect(payload.properties).not.toHaveProperty('instagram_url');
  });

  it('forwards the blocked link shape with the local save result', () => {
    const payload = buildShareExtractionCapture({
      name: 'share_local_save_resolved',
      share_id: 'share-456',
      occurred_at: Date.UTC(2026, 11, 15),
      properties: {
        platform: 'ios',
        release: '2.5.3',
        outcome: 'invalid_link',
        link_shape: 'stories',
        instagram_url: 'https://www.instagram.com/stories/someone/1/',
      },
    });

    expect(payload.properties).toMatchObject({
      outcome: 'invalid_link',
      link_shape: 'stories',
    });
    expect(payload.properties).not.toHaveProperty('instagram_url');
  });

  it('forwards the masked path pattern of an unknown instagram link', () => {
    const payload = buildShareExtractionCapture({
      name: 'share_local_save_resolved',
      share_id: 'share-457',
      occurred_at: Date.UTC(2026, 11, 19),
      properties: {
        platform: 'android',
        release: '2.5.3',
        outcome: 'invalid_link',
        link_shape: 'other_instagram',
        link_path_pattern: '/{x}/reel/{x}/',
      },
    });

    expect(payload.properties).toMatchObject({
      link_shape: 'other_instagram',
      link_path_pattern: '/{x}/reel/{x}/',
    });
  });

  it('forwards share card button clicks and dismissals with only their allowed properties', () => {
    expect(isShareExtractionEventName('reel_share_action_clicked')).toBe(true);
    expect(isShareExtractionEventName('reel_share_card_dismissed')).toBe(true);

    const clicked = buildShareExtractionCapture({
      name: 'reel_share_action_clicked',
      share_id: 'share-901',
      occurred_at: Date.UTC(2026, 10, 4),
      properties: {platform: 'ios', action: 'login', result: 'open_failed', method: 'auto'},
    });
    expect(clicked.properties).toMatchObject({action: 'login', result: 'open_failed'});
    expect(clicked.properties).not.toHaveProperty('method');

    const dismissed = buildShareExtractionCapture({
      name: 'reel_share_card_dismissed',
      share_id: 'share-901',
      occurred_at: Date.UTC(2026, 10, 4),
      properties: {platform: 'android', method: 'tap_outside', card_state: 'success', action: 'close'},
    });
    expect(dismissed.properties).toMatchObject({method: 'tap_outside', card_state: 'success'});
    expect(dismissed.properties).not.toHaveProperty('action');
  });
});
