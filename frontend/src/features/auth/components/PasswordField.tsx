import { useState, type ComponentProps } from "react";
import { View, ViewOff } from "@carbon/icons-react";
import { IconButton, TextInput } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
export function PasswordField(props: ComponentProps<typeof TextInput>) {
  const [visible, setVisible] = useState(false);
  const { t } = useTranslation();
  return (
    <TextInput
      size="lg"
      {...props}
      type={visible ? "text" : "password"}
      trailingAction={
        <IconButton
          type="button"
          size="lg"
          label={
            visible
              ? t("auth.login.hidePassword")
              : t("auth.login.showPassword")
          }
          onClick={() => setVisible(!visible)}
        >
          {visible ? <ViewOff /> : <View />}
        </IconButton>
      }
    />
  );
}
