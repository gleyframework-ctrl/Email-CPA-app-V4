import * as React from "react";
import { Search, X } from "lucide-react";
import { HelpTip } from "@/components/HelpTip";
import { cn } from "@/lib/utils";

export interface SearchBarProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "value" | "defaultValue" | "onChange" | "type"
> {
  value?: string;
  defaultValue?: string;
  onChange?: React.ChangeEventHandler<HTMLInputElement>;
  onValueChange?: (value: string) => void;
  onClear?: () => void;
  resultCount?: number;
  totalCount?: number;
  containerClassName?: string;
  helpText?: string;
  helpLabel?: string;
}

const SearchBar = React.forwardRef<HTMLInputElement, SearchBarProps>(
  (
    {
      value,
      defaultValue = "",
      onChange,
      onValueChange,
      onClear,
      resultCount,
      totalCount,
      placeholder = "Filter dashboard cards…",
      className,
      containerClassName,
      helpText,
      helpLabel,
      disabled,
      "aria-label": ariaLabel,
      ...props
    },
    ref,
  ) => {
    const isControlled = value !== undefined;
    const [internalValue, setInternalValue] = React.useState(defaultValue);
    const currentValue = isControlled ? value : internalValue;
    const inputRef = React.useRef<HTMLInputElement | null>(null);

    const setRefs = React.useCallback(
      (node: HTMLInputElement | null) => {
        inputRef.current = node;
        if (typeof ref === "function") {
          ref(node);
        } else if (ref) {
          ref.current = node;
        }
      },
      [ref],
    );

    const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
      const next = event.target.value;
      if (!isControlled) {
        setInternalValue(next);
      }
      onChange?.(event);
      onValueChange?.(next);
    };

    const handleClear = () => {
      if (!isControlled) {
        setInternalValue("");
      }
      onValueChange?.("");
      onClear?.();
      inputRef.current?.focus();
    };

    const hasQuery = currentValue.length > 0;
    const showCounts = resultCount !== undefined && totalCount !== undefined;

    return (
      <div
        className={cn(
          "glass-panel theme-transition flex items-center gap-2.5 px-3.5 py-2 focus-within:border-[var(--color-cyan)]/70 focus-within:ring-1 focus-within:ring-[var(--color-ring)]/50",
          disabled && "opacity-60 cursor-not-allowed",
          containerClassName,
        )}
      >
        <Search
          className="h-4 w-4 shrink-0 text-[var(--color-text-secondary)]"
          aria-hidden="true"
        />

        <input
          ref={setRefs}
          type="text"
          role="searchbox"
          value={currentValue}
          onChange={handleChange}
          placeholder={placeholder}
          disabled={disabled}
          aria-label={ariaLabel ?? placeholder}
          className={cn(
            "w-full min-w-0 bg-transparent text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/75 focus:outline-none focus-visible:outline-none",
            className,
          )}
          {...props}
        />

        {showCounts && (
          <span className="text-mono shrink-0 text-[11px] tabular-nums text-[var(--color-text-secondary)]">
            {resultCount}/{totalCount}
          </span>
        )}

        {hasQuery && !disabled && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear search"
            className="theme-transition inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}

        {helpText && <HelpTip label={helpLabel || ariaLabel || "Search"} text={helpText} />}
      </div>
    );
  },
);
SearchBar.displayName = "SearchBar";

export { SearchBar };
export default SearchBar;
