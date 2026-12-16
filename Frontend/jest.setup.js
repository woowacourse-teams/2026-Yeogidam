/* global jest */

jest.mock('@react-native-async-storage/async-storage', () => {
  const storage = new Map();

  return {
    __esModule: true,
    default: {
      getItem: jest.fn(key => Promise.resolve(storage.get(key) ?? null)),
      setItem: jest.fn((key, value) => {
        storage.set(key, value);
        return Promise.resolve();
      }),
      removeItem: jest.fn(key => {
        storage.delete(key);
        return Promise.resolve();
      }),
      getAllKeys: jest.fn(() => Promise.resolve([...storage.keys()])),
      removeMany: jest.fn(keys => {
        keys.forEach(key => storage.delete(key));
        return Promise.resolve();
      }),
    },
  };
});

jest.mock('@react-native-clipboard/clipboard', () => ({
  __esModule: true,
  default: {
    setString: jest.fn(),
    getString: jest.fn(() => Promise.resolve('')),
  },
}));

jest.mock('uuid', () => ({
  v4: jest.fn(() => 'test-uuid'),
}));

jest.mock('react-native-config', () => ({
  __esModule: true,
  default: {
    API_BASE_URL: 'https://api.example.com',
  },
}));

jest.mock('@sentry/react-native', () => ({
  init: jest.fn(),
  wrap: component => component,
  appStartIntegration: jest.fn(() => ({ name: 'AppStart' })),
  extendAppStart: jest.fn(),
  getExtendedAppStartSpan: jest.fn(() => ({ name: 'extended-app-start' })),
  finishExtendedAppStart: jest.fn(() => Promise.resolve()),
  setMeasurement: jest.fn(),
  startInactiveSpan: jest.fn(() => ({ end: jest.fn(), setAttribute: jest.fn() })),
}));

jest.mock('@hot-updater/react-native', () => ({
  HotUpdater: { init: jest.fn() },
  insights: jest.fn(),
  useHotUpdaterStore: jest.fn(selector =>
    selector({ progress: 0, isUpdateDownloaded: false, artifactType: null, details: null }),
  ),
}));

jest.mock('react-native-device-info', () => {
  const deviceInfoMock = require('react-native-device-info/jest/react-native-device-info-mock');
  const getVersion = jest.fn(() => '1.2.3');

  return {
    __esModule: true,
    ...deviceInfoMock,
    getVersion,
    default: {
      ...deviceInfoMock,
      getVersion,
    },
  };
});

jest.mock('./src/lib/app-update-policy', () => ({
  getAppUpdatePolicy: jest.fn(() => Promise.resolve(null)),
}));

jest.mock('react-native-linear-gradient', () => {
  const React = require('react');
  const { View } = require('react-native');

  return function LinearGradientMock({ children, ...props }) {
    return React.createElement(View, props, children);
  };
});

jest.mock('react-native-keychain', () => ({
  getGenericPassword: jest.fn(() => Promise.resolve(false)),
  setGenericPassword: jest.fn(() => Promise.resolve({ service: 'mock' })),
  resetGenericPassword: jest.fn(() => Promise.resolve(true)),
}));

jest.mock('react-native-inappbrowser-reborn', () => ({
  InAppBrowser: {
    isAvailable: jest.fn(() => Promise.resolve(true)),
    openAuth: jest.fn(() =>
      Promise.resolve({
        type: 'cancel',
      }),
    ),
    closeAuth: jest.fn(),
  },
}));

jest.mock('@invertase/react-native-apple-authentication', () => ({
  appleAuth: {
    isSupported: true,
    performRequest: jest.fn(() =>
      Promise.resolve({
        identityToken: 'apple-token',
        fullName: null,
      }),
    ),
    Error: {
      CANCELED: '1001',
    },
    Operation: {
      LOGIN: 1,
    },
    Scope: {
      EMAIL: 0,
      FULL_NAME: 1,
    },
  },
}));
