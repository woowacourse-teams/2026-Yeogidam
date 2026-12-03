import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@design-system/Text';
import { colors } from '@design-system/tokens';

import { useScreenAnalytics } from '../../analytics/uiEvents';
import {
  TERMS_DOCUMENT_BLOCKS,
  type TermsDocumentBlock,
} from './terms-content.generated';

type TermsAgreementScreenProps = { onBack: () => void };
type ContentBlock = Extract<
  TermsDocumentBlock,
  { type: 'paragraph' | 'list' | 'table' }
>;

type DocumentSubsection = {
  title: string;
  blocks: ContentBlock[];
};

type DocumentSection = {
  title: string;
  blocks: ContentBlock[];
  subsections: DocumentSubsection[];
};

type TermsDocument = {
  title: string;
  introduction: ContentBlock[];
  sections: DocumentSection[];
};

function buildTermsDocument(
  blocks: readonly TermsDocumentBlock[],
): TermsDocument {
  let title = '여기담 서비스 약관 및 개인정보 처리방침';
  let hasDocumentTitle = false;
  let currentSection: DocumentSection | null = null;
  let currentSubsection: DocumentSubsection | null = null;
  const introduction: ContentBlock[] = [];
  const sections: DocumentSection[] = [];

  blocks.forEach(block => {
    if (block.type === 'divider') {
      currentSubsection = null;
      return;
    }

    if (block.type === 'heading') {
      if (block.level === 1 && !hasDocumentTitle) {
        title = block.text;
        hasDocumentTitle = true;
        return;
      }

      if (block.level === 1) {
        currentSection = {
          title: block.text,
          blocks: [],
          subsections: [],
        };
        sections.push(currentSection);
        currentSubsection = null;
        return;
      }

      if (!currentSection) {
        return;
      }

      currentSubsection = { title: block.text, blocks: [] };
      currentSection.subsections.push(currentSubsection);
      return;
    }

    if (currentSubsection) {
      currentSubsection.blocks.push(block);
      return;
    }

    if (currentSection) {
      currentSection.blocks.push(block);
      return;
    }

    introduction.push(block);
  });

  return { title, introduction, sections };
}

const TERMS_DOCUMENT = buildTermsDocument(TERMS_DOCUMENT_BLOCKS);

function Paragraph({ text }: { text: string }) {
  return (
    <Text variant="body2" color={colors.text.secondary}>
      {text}
    </Text>
  );
}

function ListBlock({
  items,
  ordered,
}: Extract<ContentBlock, { type: 'list' }>) {
  return (
    <View style={styles.list}>
      {items.map((item, index) => (
        <View key={`${index}-${item}`} style={styles.listRow}>
          <Text
            variant="body2Strong"
            color={colors.primary[600]}
            style={styles.listMark}
          >
            {ordered ? `${index + 1}.` : '•'}
          </Text>
          <Text
            variant="body2"
            color={colors.text.secondary}
            style={styles.listText}
          >
            {item}
          </Text>
        </View>
      ))}
    </View>
  );
}

function TableBlock({
  headers,
  rows,
}: Extract<ContentBlock, { type: 'table' }>) {
  return (
    <View style={styles.table}>
      {rows.map((row, rowIndex) => (
        <View key={`${rowIndex}-${row.join('-')}`} style={styles.tableRow}>
          {headers.map((header, columnIndex) => (
            <View key={header} style={styles.tableField}>
              <Text variant="caption1Strong" color={colors.text.tertiary}>
                {header}
              </Text>
              <Text variant="body2">{row[columnIndex] ?? '-'}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

function Content({ block }: { block: ContentBlock }) {
  if (block.type === 'paragraph') {
    return <Paragraph text={block.text} />;
  }

  if (block.type === 'list') {
    return <ListBlock {...block} />;
  }

  return <TableBlock {...block} />;
}

function ContentList({ blocks }: { blocks: readonly ContentBlock[] }) {
  return (
    <>
      {blocks.map((block, index) => (
        <Content key={`${block.type}-${index}`} block={block} />
      ))}
    </>
  );
}

export function TermsAgreementScreen({ onBack }: TermsAgreementScreenProps) {
  const { button } = useScreenAnalytics('terms');

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable
          hitSlop={12}
          onPress={() => {
            button('back');
            onBack();
          }}
          style={styles.headerAction}>
          <Text variant="title1">‹</Text>
        </Pressable>
        <Text variant="title2">약관 동의</Text>
        <View style={styles.headerAction} />
      </View>

      <ScrollView bounces={false} contentContainerStyle={styles.content}>
        <View style={styles.introCard}>
          <Text variant="title2">{TERMS_DOCUMENT.title}</Text>
          <ContentList blocks={TERMS_DOCUMENT.introduction} />
        </View>

        {TERMS_DOCUMENT.sections.map(section => (
          <View key={section.title} style={styles.section}>
            <Text variant="title3">{section.title}</Text>

            {section.blocks.length > 0 ? (
              <View style={styles.sectionBody}>
                <ContentList blocks={section.blocks} />
              </View>
            ) : null}

            <View style={styles.cardList}>
              {section.subsections.map(subsection => (
                <View key={subsection.title} style={styles.card}>
                  <Text variant="headline">{subsection.title}</Text>
                  <ContentList blocks={subsection.blocks} />
                </View>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg.screen,
  },
  header: {
    height: 72,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerAction: {
    width: 44,
    height: 44,
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 36,
    gap: 32,
  },
  introCard: {
    borderRadius: 24,
    backgroundColor: colors.bg.highlight,
    padding: 22,
    gap: 10,
    borderWidth: 1,
    borderColor: colors.primary[100],
  },
  section: {
    gap: 14,
  },
  sectionBody: {
    borderRadius: 20,
    backgroundColor: colors.bg.highlight,
    padding: 18,
    gap: 12,
  },
  cardList: {
    gap: 12,
  },
  card: {
    borderRadius: 20,
    backgroundColor: colors.bg.screen,
    padding: 18,
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border.default,
  },
  list: {
    gap: 7,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  listMark: {
    minWidth: 18,
  },
  listText: {
    flex: 1,
  },
  table: {
    gap: 10,
  },
  tableRow: {
    borderRadius: 16,
    padding: 14,
    gap: 10,
    backgroundColor: colors.bg.screen,
    borderWidth: 1,
    borderColor: colors.border.default,
  },
  tableField: {
    gap: 3,
  },
});
