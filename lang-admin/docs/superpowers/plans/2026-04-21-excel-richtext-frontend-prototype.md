# Excel Rich Text Frontend Prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a React frontend prototype that uploads a `.xlsx` file, reads rich text cells from the first worksheet, converts them to safe HTML, and previews the results in the browser.

**Architecture:** Create a standalone `frontend` Vite + React + TypeScript app. Keep parsing logic in focused utility modules so the UI layer only coordinates upload, loading/error state, and rendering preview cards. Use test-first development for HTML conversion helpers and worksheet extraction logic, then integrate them into the page.

**Tech Stack:** React, TypeScript, Vite, Vitest, Testing Library, ExcelJS

---

### Task 1: Bootstrap the frontend workspace

**Files:**
- Create: `frontend/package.json`
- Create: `frontend/tsconfig.json`
- Create: `frontend/tsconfig.app.json`
- Create: `frontend/tsconfig.node.json`
- Create: `frontend/vite.config.ts`
- Create: `frontend/index.html`
- Create: `frontend/src/main.tsx`
- Create: `frontend/src/App.tsx`
- Create: `frontend/src/index.css`
- Create: `frontend/src/App.css`
- Create: `frontend/src/vite-env.d.ts`
- Test: `frontend/package.json` scripts via `npm run build`

- [ ] **Step 1: Create the app scaffold**

```bash
npm create vite@latest frontend -- --template react-ts
```

- [ ] **Step 2: Install runtime and test dependencies**

```bash
cd frontend
npm install exceljs
npm install -D vitest @testing-library/react @testing-library/jest-dom @testing-library/user-event jsdom
```

- [ ] **Step 3: Add test and build config**

```typescript
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: true,
  },
});
```

- [ ] **Step 4: Verify the scaffold builds**

Run: `cd frontend && npm run build`  
Expected: Vite production build succeeds with exit code `0`

### Task 2: Build and test HTML conversion helpers

**Files:**
- Create: `frontend/src/lib/richTextHtml.ts`
- Create: `frontend/src/lib/richTextHtml.test.ts`
- Test: `frontend/src/lib/richTextHtml.test.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
import { describe, expect, it } from 'vitest';
import { richTextToHtml } from './richTextHtml';

describe('richTextToHtml', () => {
  it('converts bold and color fragments to safe html', () => {
    const html = richTextToHtml([
      { text: 'Hello ' },
      { text: 'World', font: { bold: true, color: { argb: 'FFFF0000' } } },
    ]);

    expect(html).toBe(
      '<span>Hello </span><span style="font-weight: bold; color: #FF0000;">World</span>',
    );
  });

  it('escapes html special characters and preserves line breaks', () => {
    const html = richTextToHtml([
      { text: '<tag>\nnext', font: { italic: true } },
    ]);

    expect(html).toBe(
      '<span style="font-style: italic;">&lt;tag&gt;<br />next</span>',
    );
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd frontend && npm test -- src/lib/richTextHtml.test.ts --run`  
Expected: FAIL because `richTextToHtml` does not exist yet

- [ ] **Step 3: Write the minimal implementation**

```typescript
const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

export type RichTextFragment = {
  text?: string;
  font?: {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean | string;
    strike?: boolean;
    strikethrough?: boolean;
    color?: { argb?: string };
    size?: number;
    name?: string;
  };
};

export const richTextToHtml = (fragments: RichTextFragment[]): string =>
  fragments
    .map((fragment) => {
      const styles: string[] = [];
      const font = fragment.font;

      if (font?.bold) styles.push('font-weight: bold;');
      if (font?.italic) styles.push('font-style: italic;');
      if (font?.underline) styles.push('text-decoration: underline;');
      if (font?.strike || font?.strikethrough) {
        styles.push('text-decoration: line-through;');
      }
      if (font?.color?.argb && font.color.argb.length >= 6) {
        styles.push(`color: #${font.color.argb.slice(-6)};`);
      }
      if (font?.size) styles.push(`font-size: ${font.size}px;`);
      if (font?.name) styles.push(`font-family: ${font.name};`);

      const escapedText = escapeHtml(fragment.text ?? '').replaceAll('\n', '<br />');
      const styleAttr = styles.length > 0 ? ` style="${styles.join(' ')}"` : '';

      return `<span${styleAttr}>${escapedText}</span>`;
    })
    .join('');
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd frontend && npm test -- src/lib/richTextHtml.test.ts --run`  
Expected: PASS with both tests green

### Task 3: Build and test worksheet extraction logic

**Files:**
- Create: `frontend/src/lib/extractRichTextCells.ts`
- Create: `frontend/src/lib/extractRichTextCells.test.ts`
- Test: `frontend/src/lib/extractRichTextCells.test.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
import { describe, expect, it } from 'vitest';
import { extractRichTextCells } from './extractRichTextCells';

describe('extractRichTextCells', () => {
  it('returns rich text cells with plain text and html preview', () => {
    const worksheet = {
      rowCount: 2,
      columnCount: 2,
      eachRow: (callback: (row: any) => void) => {
        callback({
          eachCell: (options: unknown, cellCallback: (cell: any) => void) => {
            cellCallback({
              address: 'B2',
              value: {
                richText: [
                  { text: 'Hi ' },
                  { text: 'Red', font: { color: { argb: 'FFFF0000' } } },
                ],
              },
            });
          },
        });
      },
    };

    const result = extractRichTextCells(worksheet as never);

    expect(result.sheetInfo).toEqual({
      name: undefined,
      rowCount: 2,
      columnCount: 2,
    });
    expect(result.cells[0]).toMatchObject({
      address: 'B2',
      plainText: 'Hi Red',
      html: '<span>Hi </span><span style="color: #FF0000;">Red</span>',
    });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd frontend && npm test -- src/lib/extractRichTextCells.test.ts --run`  
Expected: FAIL because extraction module does not exist yet

- [ ] **Step 3: Write the minimal implementation**

```typescript
import { richTextToHtml, type RichTextFragment } from './richTextHtml';

type WorksheetLike = {
  name?: string;
  rowCount: number;
  columnCount: number;
  eachRow: (callback: (row: {
    eachCell: (
      options: { includeEmpty: boolean },
      cellCallback: (cell: { address: string; value: unknown }) => void,
    ) => void;
  }) => void) => void;
};

export const extractRichTextCells = (worksheet: WorksheetLike) => {
  const cells: Array<{
    address: string;
    plainText: string;
    html: string;
    segments: RichTextFragment[];
  }> = [];

  worksheet.eachRow((row) => {
    row.eachCell({ includeEmpty: false }, (cell) => {
      const value = cell.value as { richText?: RichTextFragment[] } | null;
      if (!value?.richText || !Array.isArray(value.richText)) return;

      cells.push({
        address: cell.address,
        plainText: value.richText.map((fragment) => fragment.text ?? '').join(''),
        html: richTextToHtml(value.richText),
        segments: value.richText,
      });
    });
  });

  return {
    sheetInfo: {
      name: worksheet.name,
      rowCount: worksheet.rowCount,
      columnCount: worksheet.columnCount,
    },
    cells,
  };
};
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd frontend && npm test -- src/lib/extractRichTextCells.test.ts --run`  
Expected: PASS with the extraction behavior green

### Task 4: Integrate upload and preview UI

**Files:**
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/App.css`
- Modify: `frontend/src/index.css`
- Create: `frontend/src/types.ts`
- Test: `frontend/src/App.test.tsx`

- [ ] **Step 1: Write the failing UI test**

```typescript
import { render, screen } from '@testing-library/react';
import App from './App';

test('renders upload title and empty state copy', () => {
  render(<App />);

  expect(screen.getByText(/Excel 富文本前端原型/i)).toBeInTheDocument();
  expect(screen.getByText(/未检测到富文本单元格/i)).toBeInTheDocument();
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd frontend && npm test -- src/App.test.tsx --run`  
Expected: FAIL until the new UI copy is implemented

- [ ] **Step 3: Implement the minimal UI**

```tsx
// App.tsx shape
// - header with title and description
// - file input accepting .xlsx
// - loading and error messages
// - summary cards for file name / sheet / row count / rich text cell count
// - preview cards that render plain text, html source, and html preview
```

- [ ] **Step 4: Run the UI test to verify it passes**

Run: `cd frontend && npm test -- src/App.test.tsx --run`  
Expected: PASS with the new upload page copy

### Task 5: Verify end-to-end quality

**Files:**
- Modify: `frontend/src/test/setup.ts`
- Test: `frontend/src/lib/richTextHtml.test.ts`
- Test: `frontend/src/lib/extractRichTextCells.test.ts`
- Test: `frontend/src/App.test.tsx`

- [ ] **Step 1: Add test setup for jest-dom**

```typescript
import '@testing-library/jest-dom';
```

- [ ] **Step 2: Run the full test suite**

Run: `cd frontend && npm test -- --run`  
Expected: PASS with all tests green

- [ ] **Step 3: Run the production build**

Run: `cd frontend && npm run build`  
Expected: PASS with Vite output under `dist/`

- [ ] **Step 4: Run the dev server once for smoke checking**

Run: `cd frontend && npm run dev -- --host 0.0.0.0`
Expected: Server starts successfully and prints a local URL
