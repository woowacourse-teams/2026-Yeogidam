package com.yeogidam.media.extraction.infrastructure;

import java.util.Arrays;

/** 한 글자를 넣거나 빼거나 바꾸는 일을 몇 번 해야 두 글이 같아지는지 센다. */
final class EditDistance {

    private EditDistance() {
    }

    static int between(String left, String right) {
        int[] previous = new int[right.length() + 1];
        Arrays.setAll(previous, index -> index);
        for (int row = 1; row <= left.length(); row++) {
            previous = nextDistances(previous, left.charAt(row - 1), right, row);
        }
        return previous[right.length()];
    }

    private static int[] nextDistances(
            int[] previous,
            char letter,
            String right,
            int row
    ) {
        int[] current = new int[previous.length];
        current[0] = row;
        for (int column = 1; column < current.length; column++) {
            int replaced = previous[column - 1];
            if (letter != right.charAt(column - 1)) {
                replaced++;
            }
            current[column] = Math.min(replaced, Math.min(previous[column], current[column - 1]) + 1);
        }
        return current;
    }
}
