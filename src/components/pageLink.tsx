import { createReactBlockSpec } from "@blocknote/react";
import {
  resolvePageLinkLabel,
  usePageDirectoryMap,
} from "../lib/pageDirectory";

export const PAGE_OPEN_EVENT = "noota:open-page";

function PageLinkButton({
  pageId,
  title,
  icon,
}: {
  pageId: string;
  title: string;
  icon: string;
}) {
  const map = usePageDirectoryMap();
  const resolved = resolvePageLinkLabel(pageId, title, icon, map);
  const live = map.get(pageId);
  const parent = live?.parent_id ? map.get(live.parent_id) : undefined;
  const crumb = parent
    ? `${parent.icon} ${parent.title || "Untitled"}`
    : null;

  return (
    <div className="page-link-wrap">
      <button
        type="button"
        className="page-link-block"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!pageId) return;
          window.dispatchEvent(
            new CustomEvent(PAGE_OPEN_EVENT, { detail: { pageId } }),
          );
        }}
      >
        <span className="page-link-icon">{resolved.icon}</span>
        <span className="page-link-title">{resolved.title}</span>
      </button>
      <div className="page-link-preview" contentEditable={false}>
        <div className="page-link-preview-icon">{resolved.icon}</div>
        {crumb ? <div className="page-link-preview-crumb">{crumb}</div> : null}
        <div className="page-link-preview-title">{resolved.title}</div>
      </div>
    </div>
  );
}

export const pageLink = createReactBlockSpec(
  {
    type: "pageLink",
    propSchema: {
      pageId: { default: "" },
      title: { default: "Untitled" },
      icon: { default: "📄" },
    },
    content: "none",
  },
  {
    render: (props) => {
      const { pageId, title, icon } = props.block.props;
      return <PageLinkButton pageId={pageId} title={title} icon={icon} />;
    },
  },
);