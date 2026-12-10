import {
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpDown,
  BookOpenCheck,
  Bookmark,
  Check,
  ChevronDown,
  CircleCheck,
  CircleDashed,
  CirclePlay,
  Folders,
  Gauge,
  ListFilter,
  Search,
  Shuffle,
  SignalHigh,
  SignalLow,
  SignalMedium,
  X,
} from "lucide-react";
import { ProblemCard } from "./ProblemCard";
import "@/shared/ui/shared-ui.css";
import "./ProblemCatalogPanel.css";
import { isFreeStarterProblem } from "../lib/access";
import type { DifficultyFilter, Problem } from "../model/problem-library";
import type {
  CatalogFilters,
  DifficultyCounts,
  ProblemLibraryAccessState,
  ProblemCatalogPagination,
  ProblemLibraryPersistenceState,
  ProblemLibraryMetrics,
  SortMode,
  StatusFilter,
} from "../model/types";

interface DropdownOption<TValue extends string> {
  label: string;
  value: TValue;
}

interface ProblemCatalogPanelProps {
  access: ProblemLibraryAccessState;
  bookmarkedIds: Set<string>;
  categories: string[];
  difficultyCounts: DifficultyCounts;
  difficultyLevels: DifficultyFilter[];
  filters: CatalogFilters;
  metrics: ProblemLibraryMetrics;
  pagination: ProblemCatalogPagination;
  paginatedProblems: Problem[];
  persistence: ProblemLibraryPersistenceState;
  practicedIds: Set<string>;
  startedIds: Set<string>;
  onCategoryChange: (category: string) => void;
  onClearFilters: () => void;
  onDifficultyChange: (difficulty: DifficultyFilter) => void;
  onPageChange: (page: number) => void;
  onPickRandomProblem: () => void;
  onResetProgress: () => void;
  onSearchChange: (search: string) => void;
  onSelectProblem: (problemId: string) => void;
  onSortChange: (sortBy: SortMode) => void;
  onStatusChange: (status: StatusFilter) => void;
  onToggleBookmark: (problemId: string) => void;
}

const statusOptions: Array<{ id: StatusFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "bookmarked", label: "Saved" },
  { id: "started", label: "Started" },
  { id: "practiced", label: "Done" },
  { id: "unpracticed", label: "Open" },
];

const filterIconProps = {
  "aria-hidden": true,
  size: 14,
  strokeWidth: 2.25,
} as const;

const difficultyIcons: Record<DifficultyFilter, ReactNode> = {
  All: <Gauge {...filterIconProps} />,
  Easy: <SignalLow {...filterIconProps} />,
  Medium: <SignalMedium {...filterIconProps} />,
  Hard: <SignalHigh {...filterIconProps} />,
};

const statusIcons: Record<StatusFilter, ReactNode> = {
  all: <ListFilter {...filterIconProps} />,
  bookmarked: <Bookmark {...filterIconProps} />,
  started: <CirclePlay {...filterIconProps} />,
  practiced: <CircleCheck {...filterIconProps} />,
  unpracticed: <CircleDashed {...filterIconProps} />,
};

const sortOptions: Array<DropdownOption<SortMode>> = [
  { label: "Recommended", value: "recommended" },
  { label: "Difficulty", value: "difficulty" },
  { label: "Title", value: "title" },
  { label: "Category", value: "category" },
];

interface FilterChoiceProps {
  checked: boolean;
  count?: number;
  icon: ReactNode;
  label: string;
  name: string;
  onChange: () => void;
  value: string;
}

const FilterChoice = ({
  checked,
  count,
  icon,
  label,
  name,
  onChange,
  value,
}: FilterChoiceProps) => (
  <label className="catalog-filter-choice">
    <input checked={checked} name={name} onChange={onChange} type="radio" value={value} />
    <span className="catalog-filter-choice__surface">
      <span className="catalog-filter-choice__icon" aria-hidden="true">
        {icon}
      </span>
      <span className="catalog-filter-choice__label">{label}</span>
      {typeof count === "number" && (
        <span className="catalog-filter-choice__count"> {count}</span>
      )}
      <span className="catalog-filter-choice__indicator" aria-hidden="true">
        <Check size={11} strokeWidth={2.5} />
      </span>
    </span>
  </label>
);

interface FilterDropdownProps<TValue extends string> {
  icon: ReactNode;
  id: string;
  label: string;
  options: Array<DropdownOption<TValue>>;
  value: TValue;
  onChange: (value: TValue) => void;
}

const FilterDropdown = <TValue extends string>({
  icon,
  id,
  label,
  options,
  value,
  onChange,
}: FilterDropdownProps<TValue>) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const typeaheadRef = useRef({ text: "", time: 0 });
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [position, setPosition] = useState<{ left: number; top: number; width: number; maxHeight: number } | null>(null);
  const selectedIndex = Math.max(0, options.findIndex(option => option.value === value));
  const listboxId = `${id}-options`;
  const dialog = rootRef.current?.closest("dialog");

  const openMenu = (index = selectedIndex) => {
    if (!options.length) return;
    typeaheadRef.current = { text: "", time: 0 };
    setActiveIndex(index);
    setPosition(null);
    setIsOpen(true);
  };

  const selectOption = (index: number) => {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  useLayoutEffect(() => {
    if (!isOpen || !triggerRef.current || !dialog) return;
    const updatePosition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const bounds = trigger.getBoundingClientRect();
      const parentBounds = dialog.getBoundingClientRect();
      const bodyBounds = trigger.closest(".catalog-filter-drawer__body")?.getBoundingClientRect() ?? parentBounds;
      if (bounds.bottom <= bodyBounds.top || bounds.top >= bodyBounds.bottom) {
        setIsOpen(false);
        return;
      }
      const below = Math.max(0, bodyBounds.bottom - bounds.bottom - 8);
      const above = Math.max(0, bounds.top - bodyBounds.top - 8);
      const desiredHeight = Math.min(280, options.length * 42 + 12);
      const openAbove = below < desiredHeight && above > below;
      const maxHeight = Math.max(44, Math.min(desiredHeight, openAbove ? above : below));
      const next = {
        left: bounds.left - parentBounds.left - dialog.clientLeft,
        top: (openAbove ? bounds.top - maxHeight - 6 : bounds.bottom + 6) - parentBounds.top - dialog.clientTop,
        width: bounds.width,
        maxHeight,
      };
      setPosition(current => current &&
        current.left === next.left && current.top === next.top &&
        current.width === next.width && current.maxHeight === next.maxHeight
        ? current : next);
    };
    const handleScroll = (event: Event) => {
      if (event.target !== menuRef.current) updatePosition();
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    document.addEventListener("scroll", handleScroll, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      document.removeEventListener("scroll", handleScroll, true);
    };
  }, [isOpen, dialog, options.length]);

  useLayoutEffect(() => {
    if (isOpen && position) {
      menuRef.current?.querySelector<HTMLElement>(`[data-option-index="${activeIndex}"]`)?.scrollIntoView({ block: "nearest" });
    }
  }, [isOpen, activeIndex, position]);

  useEffect(() => {
    if (!isOpen) return;
    const close = () => setIsOpen(false);
    const closeOutside = (event: Event) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) close();
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    dialog?.addEventListener("close", close);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      dialog?.removeEventListener("close", close);
    };
  }, [isOpen, dialog]);

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Tab") {
      setIsOpen(false);
      return;
    }
    if (event.key === "Escape" && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const index = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1
        : isOpen ? (activeIndex + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length : selectedIndex;
      if (isOpen) setActiveIndex(index);
      else openMenu(index);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (isOpen) selectOption(activeIndex);
      else openMenu();
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now();
      const text = now - typeaheadRef.current.time < 700 ? typeaheadRef.current.text + event.key.toLowerCase() : event.key.toLowerCase();
      typeaheadRef.current = { text, time: now };
      const query = [...text].every(character => character === text[0]) ? text[0] : text;
      const start = isOpen ? activeIndex : selectedIndex;
      const index = options.map((_, offset) => (start + offset + 1) % options.length)
        .find(index => options[index].label.toLowerCase().startsWith(query));
      if (index !== undefined) {
        event.preventDefault();
        setActiveIndex(index);
        setIsOpen(true);
      }
    }
  };

  return (
    <div ref={rootRef} className="catalog-filter-select">
      <span id={`${id}-label`} className="catalog-filter-select__label">{label}</span>
      <button
        ref={triggerRef}
        id={id}
        role="combobox"
        aria-controls={isOpen && position ? listboxId : undefined}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-labelledby={`${id}-label ${id}-value`}
        aria-activedescendant={isOpen && position ? `${listboxId}-${activeIndex}` : undefined}
        className="catalog-filter-select__trigger"
        type="button"
        onClick={() => isOpen ? setIsOpen(false) : openMenu()}
        onKeyDown={handleKeyDown}
      >
        <span className="catalog-filter-select__icon" aria-hidden="true">{icon}</span>
        <span id={`${id}-value`} className="catalog-filter-select__value">{options[selectedIndex]?.label}</span>
        <ChevronDown aria-hidden="true" className="catalog-filter-select__chevron" size={15} strokeWidth={2} />
      </button>
      {isOpen && position && dialog && createPortal(
        <div
          ref={menuRef}
          id={listboxId}
          role="listbox"
          aria-labelledby={`${id}-label`}
          className="catalog-filter-select__menu"
          style={position}
          onKeyDown={handleKeyDown}
        >
          {options.map((option, index) => (
            <button
              key={option.value}
              id={`${listboxId}-${index}`}
              role="option"
              aria-selected={option.value === value}
              tabIndex={-1}
              data-option-index={index}
              className={`catalog-filter-select__option ${activeIndex === index ? "catalog-filter-select__option--active" : ""}`}
              type="button"
              onMouseDown={event => event.preventDefault()}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => selectOption(index)}
            >
              <span>{option.label}</span>
              <Check aria-hidden="true" size={15} strokeWidth={2} />
            </button>
          ))}
        </div>, dialog,
      )}
    </div>
  );
};

const buildPaginationItems = (
  currentPage: number,
  totalPages: number,
): Array<number | string> => {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  if (currentPage <= 3) {
    return [1, 2, 3, 4, "ellipsis-right", totalPages];
  }

  if (currentPage >= totalPages - 2) {
    return [
      1,
      "ellipsis-left",
      totalPages - 3,
      totalPages - 2,
      totalPages - 1,
      totalPages,
    ];
  }

  return [
    1,
    "ellipsis-left",
    currentPage - 1,
    currentPage,
    currentPage + 1,
    "ellipsis-right",
    totalPages,
  ];
};

export const ProblemCatalogPanel = ({
  access,
  bookmarkedIds,
  categories,
  difficultyCounts,
  difficultyLevels,
  filters,
  metrics,
  pagination,
  paginatedProblems,
  persistence,
  practicedIds,
  startedIds,
  onCategoryChange,
  onClearFilters,
  onDifficultyChange,
  onPageChange,
  onPickRandomProblem,
  onSearchChange,
  onSelectProblem,
  onSortChange,
  onStatusChange,
  onToggleBookmark,
}: ProblemCatalogPanelProps) => {
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const filterDrawerRef = useRef<HTMLDialogElement>(null);
  const filterDrawerId = useId();
  const filterDrawerTitleId = useId();
  const activeFilterCount = [
    filters.category !== "All",
    filters.difficulty !== "All",
    filters.status !== "all",
    filters.sortBy !== "recommended",
  ].filter(Boolean).length;

  useEffect(() => {
    const drawer = filterDrawerRef.current;
    if (!isFilterDrawerOpen || !drawer) return;

    const previousOverflow = document.body.style.overflow;
    drawer.showModal();
    document.body.style.overflow = "hidden";

    return () => {
      drawer.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [isFilterDrawerOpen]);

  const clearDrawerFilters = (): void => {
    onCategoryChange("All");
    onDifficultyChange("All");
    onStatusChange("all");
    onSortChange("recommended");
  };

  const completionPercent =
    metrics.totalProblems === 0
      ? 0
      : Math.round((metrics.practicedCount / metrics.totalProblems) * 100);
  const problemRangeLabel =
    pagination.totalItems === 0
      ? "No problems"
      : pagination.pageStart === pagination.pageEnd
        ? `Problem ${pagination.pageStart} of ${pagination.totalItems}`
        : `Problems ${pagination.pageStart}-${pagination.pageEnd} of ${pagination.totalItems}`;

  const handleSearchChange = (event: ChangeEvent<HTMLInputElement>): void => {
    onSearchChange(event.target.value);
  };

  const categoryOptions: Array<DropdownOption<string>> = categories.map(
    (category) => ({
      label: category,
      value: category,
    }),
  );

  return (
    <section className="catalog panel" data-tour-target="problem-library">
      <div className="catalog-head">
        <div className="catalog-head__copy">
          <div className="catalog-title">
            <BookOpenCheck aria-hidden="true" size={18} strokeWidth={1.9} />
            <div className="catalog-title__text">
              <h2>Problems</h2>
              <div className="catalog-summary" aria-label="Library summary">
                <span className="catalog-summary__range">
                  {problemRangeLabel}
                </span>

                <span>{metrics.visibleCount} shown</span>
                <span>{metrics.startedCount} started</span>
                <span>{metrics.practicedCount} done</span>
                <span>{metrics.bookmarkedCount} saved</span>
                <div
                  aria-label={`${completionPercent}% of problems practiced`}
                  aria-valuemax={100}
                  aria-valuemin={0}
                  aria-valuenow={completionPercent}
                  className="catalog-summary__meter"
                  role="meter"
                >
                  <span
                    style={{
                      minWidth: completionPercent > 0 ? 6 : undefined,
                      width: `${completionPercent}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="catalog-head__side">
          <div className="catalog-actions">
            <label className="field catalog-search">
              <span className="catalog-search__label">Search problems</span>
              <div className="field__control field__control--search">
                <Search aria-hidden="true" size={15} strokeWidth={2} />
                <input
                  type="search"
                  placeholder="Search problems"
                  autoComplete="off"
                  value={filters.search}
                  onChange={handleSearchChange}
                />
              </div>
            </label>
            <button
              aria-label="Pick a random problem"
              className="primary-action catalog-actions__random"
              title="Pick a random problem"
              type="button"
              onClick={onPickRandomProblem}
            >
              <Shuffle aria-hidden="true" size={17} strokeWidth={2} />
            </button>
            <button
              aria-controls={filterDrawerId}
              aria-expanded={isFilterDrawerOpen}
              aria-haspopup="dialog"
              className="secondary-action catalog-actions__filters"
              data-tour-target="library-filters"
              type="button"
              onClick={() => setIsFilterDrawerOpen(true)}
            >
              <ListFilter aria-hidden="true" size={16} strokeWidth={2} />
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
            </button>
          </div>
        </div>
      </div>

      <dialog
        ref={filterDrawerRef}
        id={filterDrawerId}
        aria-labelledby={filterDrawerTitleId}
        aria-describedby={`${filterDrawerTitleId}-description`}
        className="catalog-filter-drawer"
        onCancel={(event) => {
          event.preventDefault();
          setIsFilterDrawerOpen(false);
        }}
        onClose={() => setIsFilterDrawerOpen(false)}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
            setIsFilterDrawerOpen(false);
          }
        }}
      >
        <header className="catalog-filter-drawer__header">
          <div className="catalog-filter-drawer__heading">
            <h2 id={filterDrawerTitleId} className="catalog-filter-drawer__title">Filters</h2>
            <p id={`${filterDrawerTitleId}-description`}>Find your next practice problem.</p>
          </div>
          <button
            aria-label="Close filters"
            className="secondary-action catalog-filter-drawer__close"
            type="button"
            onClick={() => setIsFilterDrawerOpen(false)}
          >
            <X aria-hidden="true" size={19} strokeWidth={2} />
          </button>
        </header>
        <section className="catalog-filter-drawer__body" aria-label="Problem filters">
          <div className="catalog-filter-drawer__section">
            <FilterDropdown
              icon={<Folders aria-hidden="true" size={15} strokeWidth={2} />}
              id="category-filter"
              label="Category"
              options={categoryOptions}
              value={filters.category}
              onChange={onCategoryChange}
            />
          </div>
          <div className="catalog-filter-drawer__section">
            <fieldset className="catalog-filter-drawer__group">
              <legend>Difficulty</legend>
              <div className="catalog-filter-drawer__choices">
                {difficultyLevels.map((level) => (
                  <FilterChoice
                    key={level}
                    checked={filters.difficulty === level}
                    count={level === "All" ? metrics.baseFilteredCount : difficultyCounts[level]}
                    icon={difficultyIcons[level]}
                    label={level}
                    name={`${filterDrawerId}-difficulty`}
                    value={level}
                    onChange={() => onDifficultyChange(level)}
                  />
                ))}
              </div>
            </fieldset>
          </div>
          <div className="catalog-filter-drawer__section">
            <fieldset className="catalog-filter-drawer__group">
              <legend>Practice status</legend>
              <div className="catalog-filter-drawer__choices catalog-filter-drawer__choices--status">
                {statusOptions.map((status) => (
                  <FilterChoice
                    key={status.id}
                    checked={filters.status === status.id}
                    icon={statusIcons[status.id]}
                    label={status.label}
                    name={`${filterDrawerId}-status`}
                    value={status.id}
                    onChange={() => onStatusChange(status.id)}
                  />
                ))}
              </div>
            </fieldset>
          </div>
          <div className="catalog-filter-drawer__section">
            <FilterDropdown
              icon={<ArrowUpDown aria-hidden="true" size={15} strokeWidth={2} />}
              id="sort-filter"
              label="Sort by"
              options={sortOptions}
              value={filters.sortBy}
              onChange={onSortChange}
            />
          </div>
        </section>
        <footer className="catalog-filter-drawer__footer">
          <p role="status"><strong>{metrics.visibleCount}</strong> {metrics.visibleCount === 1 ? "problem matches" : "problems match"} your filters</p>
          <div className="catalog-filter-drawer__actions">
            <button className="secondary-action catalog-filter-drawer__reset" type="button" disabled={activeFilterCount === 0} onClick={clearDrawerFilters}>Clear filters</button>
            <button className="primary-action" type="button" onClick={() => setIsFilterDrawerOpen(false)}>View results</button>
          </div>
        </footer>
      </dialog>

      <div className="problem-list" data-tour-target="library-problems">
        {paginatedProblems.length > 0 ? (
          paginatedProblems.map((problem) => (
            <ProblemCard
              key={problem.id}
              isBookmarked={bookmarkedIds.has(problem.id)}
              isLocked={
                !access.hasPremiumCatalog && !isFreeStarterProblem(problem.id)
              }
              isPracticed={practicedIds.has(problem.id)}
              isStarted={startedIds.has(problem.id)}
              problem={problem}
              onSelect={() => onSelectProblem(problem.id)}
              onToggleBookmark={() => onToggleBookmark(problem.id)}
            />
          ))
        ) : (
          <article className="empty-state">
            <h3>No matches.</h3>
            <button
              className="secondary-action"
              type="button"
              onClick={onClearFilters}
            >
              Clear
            </button>
          </article>
        )}
      </div>

      {pagination.totalItems > 0 ? (
        <div className="catalog-pagination">
          <p className="catalog-pagination__summary">
            {pagination.pageStart}-{pagination.pageEnd} /{" "}
            {pagination.totalItems}
          </p>

          <div className="catalog-pagination__controls">
            <button
              className="secondary-action catalog-pagination__button"
              type="button"
              disabled={pagination.currentPage === 1}
              onClick={() => onPageChange(pagination.currentPage - 1)}
            >
              Previous
            </button>

            <div className="catalog-pagination__pages">
              {buildPaginationItems(
                pagination.currentPage,
                pagination.totalPages,
              ).map((item) =>
                typeof item === "number" ? (
                  <button
                    key={item}
                    className={`catalog-pagination__page ${
                      pagination.currentPage === item
                        ? "catalog-pagination__page--active"
                        : ""
                    }`}
                    type="button"
                    onClick={() => onPageChange(item)}
                  >
                    {item}
                  </button>
                ) : (
                  <span key={item} className="catalog-pagination__ellipsis">
                    ...
                  </span>
                ),
              )}
            </div>

            <button
              className="secondary-action catalog-pagination__button"
              type="button"
              disabled={pagination.currentPage === pagination.totalPages}
              onClick={() => onPageChange(pagination.currentPage + 1)}
            >
              Next
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
};
