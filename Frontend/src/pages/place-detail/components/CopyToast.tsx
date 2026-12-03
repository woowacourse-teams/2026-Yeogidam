import React, {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { Text } from '@design-system/Text';
import { colors } from '@design-system/tokens';

type CopyToastContextValue = {
  showCopyToast: (message: string) => void;
};

const CopyToastContext = createContext<CopyToastContextValue | null>(null);

export function CopyToastProvider({
  children,
  bottomOffset = 16,
  notice,
}: {
  children: ReactNode;
  bottomOffset?: number;
  /** Provider 바깥에서 띄울 토스트입니다. id가 바뀔 때마다 한 번씩 보여줍니다. */
  notice?: { id: number; message: string } | null;
}) {
  const [message, setMessage] = useState('');
  const [visible, setVisible] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showCopyToast = useCallback((nextMessage: string) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }

    setMessage(nextMessage);
    setVisible(true);
    timerRef.current = setTimeout(() => setVisible(false), 1800);
  }, []);

  useEffect(() => {
    if (notice) {
      showCopyToast(notice.message);
    }
  }, [notice, showCopyToast]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  return (
    <CopyToastContext.Provider value={{ showCopyToast }}>
      <View pointerEvents="box-none" style={styles.screen}>
        {children}
        <CopyToast
          visible={visible}
          message={message}
          bottomOffset={bottomOffset}
        />
      </View>
    </CopyToastContext.Provider>
  );
}

export function useCopyToast() {
  const context = useContext(CopyToastContext);

  if (!context) {
    throw new Error('useCopyToast must be used inside CopyToastProvider');
  }

  return context;
}

function CopyToast({
  visible,
  message,
  bottomOffset,
}: {
  visible: boolean;
  message: string;
  bottomOffset: number;
}) {
  const translateY = useRef(new Animated.Value(72)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: visible ? 0 : 72,
        duration: visible ? 180 : 140,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: visible ? 1 : 0,
        duration: visible ? 160 : 120,
        useNativeDriver: true,
      }),
    ]).start();
  }, [opacity, translateY, visible]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.toast,
        { bottom: bottomOffset, opacity, transform: [{ translateY }] },
      ]}
    >
      <Text variant="body2Strong" color={colors.text.inverse} style={styles.text}>
        {message}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  toast: {
    position: 'absolute',
    left: 24,
    right: 24,
    height: 52,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: colors.text.primary,
    alignItems: 'flex-start',
    justifyContent: 'center',
    zIndex: 20,
    elevation: 20,
  },
  text: {
    textAlign: 'left',
  },
});
