# 從 starter 複製的檔案

下列檔案從 React Aria 官方的 Tailwind starter 複製，再改用 selah 的 design token。每個檔案的開頭寫出它改了什麼。

- 來源：[adobe/react-spectrum](https://github.com/adobe/react-spectrum) 的 `starters/tailwind/src`
- 來源 commit：[`4582debe2ae8f6bea0aae29a4278b2b0d7add391`](https://github.com/adobe/react-spectrum/tree/4582debe2ae8f6bea0aae29a4278b2b0d7add391/starters/tailwind/src)
- 授權：Apache License 2.0，Copyright 2019 Adobe。全文見 [`LICENSE-react-spectrum`](LICENSE-react-spectrum)。

| 本套件的檔案 | Starter 的檔案 |
| --- | --- |
| `src/AlertDialog.tsx` | `src/AlertDialog.tsx` |
| `src/Breadcrumbs.tsx` | `src/Breadcrumbs.tsx` |
| `src/Button.tsx` | `src/Button.tsx` |
| `src/CheckboxGroup.tsx` | `src/CheckboxGroup.tsx` 與 `src/Checkbox.tsx` |
| `src/ChipGroup.tsx` | `src/TagGroup.tsx` |
| `src/ComboBox.tsx` | `src/ComboBox.tsx` |
| `src/DataTable.tsx` | `src/Table.tsx` |
| `src/Dialog.tsx` | `src/Dialog.tsx`、`src/Modal.tsx` |
| `src/Disclosure.tsx` | `src/Disclosure.tsx` |
| `src/DropZone.tsx` | `src/DropZone.tsx` |
| `src/Field.tsx` | `src/Field.tsx` 與 `src/FieldButton.tsx` |
| `src/focusRing.ts` | `src/utils.ts` 的 `focusRing` |
| `src/Form.tsx` | `src/Form.tsx` |
| `src/GridList.tsx` | `src/GridList.tsx` |
| `src/Link.tsx` | `src/Link.tsx` |
| `src/Menu.tsx` | `src/Menu.tsx`、`src/ListBox.tsx` 的 `dropdownItemStyles` |
| `src/NumberField.tsx` | `src/NumberField.tsx` |
| `src/Option.tsx` | `src/ListBox.tsx` 的 `DropdownItem` |
| `src/Popover.tsx` | `src/Popover.tsx` |
| `src/popoverStyles.ts` | `src/Popover.tsx` 的樣式 |
| `src/RadioGroup.tsx` | `src/RadioGroup.tsx` |
| `src/SearchField.tsx` | `src/SearchField.tsx` |
| `src/Select.tsx` | `src/Select.tsx` |
| `src/Separator.tsx` | `src/Separator.tsx` |
| `src/Sheet.tsx` | `src/Sheet.tsx` |
| `src/Slider.tsx` | `src/Slider.tsx` |
| `src/Tabs.tsx` | `src/Tabs.tsx` |
| `src/TagField.tsx` | `src/TokenField.tsx` |
| `src/TextField.tsx` | `src/TextField.tsx` |
| `src/Toast.tsx` | `src/Toast.tsx` |
| `src/ToggleButton.tsx` | `src/ToggleButton.tsx` |

從 starter 複製新的元件時，以同一個 commit 為來源，並把它加進上表。改用較新的 commit 時，更新上面的來源 commit。
