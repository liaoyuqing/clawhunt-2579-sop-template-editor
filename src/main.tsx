import React from "react";
import ReactDOM from "react-dom/client";
import { ConfigProvider } from "tdesign-react";
import zhConfig from "tdesign-react/es/locale/zh_CN";
import "tdesign-react/es/style/index.css";
import TemplateEditorPage from "./components/sop/TemplateEditorPage";
import { setMockServerActive } from "./api/sop";

// MSW is optional: when the service worker cannot start (for example in a
// static preview without the generated worker file) the API client silently
// uses the in-process mock backend instead.
const enableMock = import.meta.env?.VITE_ENABLE_MSW !== "false";

async function bootstrap() {
  if (enableMock) {
    try {
      const { startMockServer } = await import("./mock/browser");
      setMockServerActive(await startMockServer());
    } catch {
      setMockServerActive(false);
    }
  }
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <ConfigProvider globalConfig={zhConfig}>
        <TemplateEditorPage />
      </ConfigProvider>
    </React.StrictMode>,
  );
}

void bootstrap();
