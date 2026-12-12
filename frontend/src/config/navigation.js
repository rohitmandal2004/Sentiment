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
 * Single shared navigation configuration used by TopNav, BottomNav, MoreSheet,
 * and React Router routes so page names, paths, and icons stay 100% in sync.
 */
export const NAV_PAGES = [
  {
    id: "home",
    name: "Home",
    path: "/",
    icon: LayoutGrid,
    group: "primary",
  },
  {
    id: "ranking",
    name: "Ranking",
    path: "/ranking",
    icon: Trophy,
    group: "primary",
  },
  {
    id: "compare",
    name: "Compare",
    path: "/compare",
    icon: GitCompare,
    group: "primary",
  },
  {
    id: "try-it",
    name: "Try it",
    path: "/try-it",
    icon: Sparkles,
    group: "primary",
  },
  {
    id: "detail",
    name: "App Detail",
    path: "/apps",
    icon: BarChart2,
    group: "more",
  },
  {
    id: "accuracy",
    name: "Model Accuracy",
    path: "/accuracy",
    icon: Activity,
    group: "more",
  },
  {
    id: "limitations",
    name: "Limitations",
    path: "/limitations",
    icon: AlertTriangle,
    group: "more",
  },
  {
    id: "upload",
    name: "Upload",
    path: "/upload",
    icon: UploadCloud,
    group: "more",
  },
];

export const PRIMARY_NAV_PAGES = NAV_PAGES.filter((p) => p.group === "primary");
export const MORE_NAV_PAGES = NAV_PAGES.filter((p) => p.group === "more");
