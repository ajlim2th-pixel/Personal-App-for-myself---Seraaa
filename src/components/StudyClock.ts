import { createContext } from "react";
import type { FocusClock } from "@/hooks/useFocusClock";
export const ClockContext = createContext<FocusClock | null>(null);
