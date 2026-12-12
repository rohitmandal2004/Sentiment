import {
  Activity,
  AlertTriangle,
  BarChart2,
  GitCompare,
  LayoutGrid,
  Sparkles,
  Trophy,
  UploadCloud,
} from "lucide-react";

/**
 * Single shared navigation configuration for the `/app` dashboard used by
 * TopNav, BottomNav, MoreSheet, and React Router so routes stay in sync.
 */
export const NAV_PAGES = [
  {
    id: "home",
    name: "Home",
    path: "/app",
    icon: LayoutGrid,
    group: "primary",
  },
  {
    id: "ranking",
    name: "Ranking",
    path: "/app/ranking",
    icon: Trophy,
    group: "primary",
  },
  {
    id: "compare",
    name: "Compare",
    path: "/app/compare",
    icon: GitCompare,
    group: "primary",
  },
  {
    id: "try-it",
    name: "Try it",
    path: "/app/try-it",
    icon: Sparkles,
    group: "primary",
  },
  {
    id: "detail",
    name: "App Detail",
    path: "/app/apps",
    icon: BarChart2,
    group: "more",
  },
  {
    id: "accuracy",
    name: "Model Accuracy",
    path: "/app/model-accuracy",
    icon: Activity,
    group: "more",
  },
  {
    id: "limitations",
    name: "Limitations",
    path: "/app/limitations",
    icon: AlertTriangle,
    group: "more",
  },
  {
    id: "upload",
    name: "Upload",
    path: "/app/upload",
    icon: UploadCloud,
    group: "more",
  },
];

export const PRIMARY_NAV_PAGES = NAV_PAGES.filter((p) => p.group === "primary");
export const MORE_NAV_PAGES = NAV_PAGES.filter((p) => p.group === "more");
