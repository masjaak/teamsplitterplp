import "@/styles.css";
import { createRoot } from "react-dom/client";
import { screens } from "../../member-redesign/screens/admin-squads";
const Screen = screens[0].component;
createRoot(document.getElementById("root")!).render(<Screen />);
