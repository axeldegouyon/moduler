import { useParams } from "react-router-dom";
import { useApi } from "../../../../lib/api";
import { type EditorData, PageEditor } from "../../../../lib/page-editor";
import { Ready } from "../../../../lib/ui";

/** Writes a new page, or changes one. */
export default function PageEditorPage() {
  const { id } = useParams();
  const isNew = id === "new";
  const loaded = useApi<EditorData>(isNew ? "pages?limit=1" : `pages/${id}`);
  return (
    <Ready of={loaded}>
      {(data) => (
        // Built again once the page is saved, from what the server kept.
        <PageEditor
          key={isNew ? "new" : data.page?.updated_at}
          data={isNew ? { ...data, page: undefined } : data}
          onSaved={loaded.reload}
        />
      )}
    </Ready>
  );
}
