import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { MarkdownEditor } from "@/shared/ui/kit";
import MarkdownRenderer from "../MarkdownRenderer";
import { useMarkdownImageUpload } from "../MarkdownImageUploadContext";

type Props = Omit<ComponentProps<typeof MarkdownEditor>, "renderPreview" | "uploadImage" | "labels"> & {
  preview?: boolean;
};

export function MarkdownInput({ preview = true, ...props }: Props) {
  const { t } = useTranslation("common");
  const uploadImage = useMarkdownImageUpload();
  return (
    <MarkdownEditor
      {...props}
      uploadImage={uploadImage ?? undefined}
      renderPreview={preview ? (text) => <MarkdownRenderer>{text}</MarkdownRenderer> : undefined}
      labels={{
        heading: t("markdownInput.format.heading", "標題"),
        bold: t("markdownInput.format.bold", "粗體"),
        italic: t("markdownInput.format.italic", "斜體"),
        link: t("markdownInput.format.link", "連結"),
        bulletList: t("markdownInput.format.bulletList", "項目清單"),
        numberedList: t("markdownInput.format.numberedList", "編號清單"),
        quote: t("markdownInput.format.quote", "引用"),
        code: t("markdownInput.format.code", "程式碼區塊"),
        expand: t("markdownInput.expand", "全螢幕"),
        collapse: t("markdownInput.collapse", "離開全螢幕"),
        uploading: t("markdownInput.uploading", "正在上傳圖片…"),
        uploadError: t("markdownInput.uploadError", "圖片上傳失敗"),
        retry: t("markdownInput.retry", "重試"),
        edit: t("markdownInput.edit", "編輯"),
        preview: t("markdownInput.preview", "預覽"),
        formats: t("markdownInput.formats", "格式"),
        image: t("markdownInput.image", "插入圖片"),
        pickImage: t("markdownInput.pickImage", "選擇圖片"),
        empty: t("markdownInput.empty", "沒有內容"),
      }}
    />
  );
}
