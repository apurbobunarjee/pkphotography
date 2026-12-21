import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

export interface WizardOptionObject {
  value: string;
  label: string;
  price?: string;
  group?: string;
  category?: string;
  packageId?: number;
}

export type WizardOption = string | WizardOptionObject;

export type WizardAnswers = Record<string, string | string[] | boolean | number | undefined>;

export interface WizardStepConfig {
  key: string;
  label: string;
  q: string | ((answers: WizardAnswers) => string);
  hint?: string | ((answers: WizardAnswers) => string);
  type: 'single' | 'multi' | 'text' | 'email' | 'tel' | 'date' | 'textarea';
  layout?: 'packages';
  skipLabel?: string;
  options?: WizardOption[] | ((answers: WizardAnswers) => WizardOption[]);
  ph?: string;
  autocomplete?: string;
  required?: boolean;
  visibleIf?: (answers: WizardAnswers) => boolean;
  customValidate?: (value: unknown, answers: WizardAnswers) => string | null;
}

interface StepWizardProps {
  steps: WizardStepConfig[];
  initialAnswers?: WizardAnswers;
  submitLabel?: string;
  reviewHint?: string;
  phoneDisplay?: string;
  className?: string;
  onSubmit: (answers: WizardAnswers) => Promise<{
    referenceCode?: string;
    message?: string;
  }>;
  renderStepExtra?: (step: WizardStepConfig, answers: WizardAnswers) => React.ReactNode;
}

function normalizeOption(opt: WizardOption): WizardOptionObject {
  if (typeof opt === 'string') return { value: opt, label: opt };
  return opt;
}

function getStepText(
  v: string | ((answers: WizardAnswers) => string) | undefined,
  answers: WizardAnswers
): string {
  if (!v) return '';
  return typeof v === 'function' ? v(answers) : v;
}

export function StepWizard({
  steps,
  initialAnswers,
  submitLabel = 'Submit Request',
  reviewHint = 'Check everything looks right, then submit your request directly to our studio.',
  phoneDisplay = '01617-666229',
  className = '',
  onSubmit,
  renderStepExtra,
}: StepWizardProps) {
  const [answers, setAnswers] = useState<WizardAnswers>(() => ({ ...(initialAnswers || {}) }));
  const [stepIdx, setStepIdx] = useState(0);
  const [pkgCategoryFilter, setPkgCategoryFilter] = useState<string>('All');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [doneResult, setDoneResult] = useState<{
    referenceCode?: string;
    message?: string;
  } | null>(null);

  // Reset when initialAnswers changes (e.g. clicking Book us now from a Package modal)
  const initialKey = useMemo(() => JSON.stringify(initialAnswers || {}), [initialAnswers]);
  useEffect(() => {
    setAnswers({ ...(initialAnswers || {}) });
    setStepIdx(0);
    setErrorMsg(null);
    setDoneResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialKey]);

  const isVisible = (st: WizardStepConfig, ans: WizardAnswers) =>
    !st.visibleIf || st.visibleIf(ans);

  const visibleSteps = useMemo(
    () => steps.filter((st) => isVisible(st, answers)),
    [steps, answers]
  );

  const reviewSteps = useMemo(() => {
    if (!answers._fromPackage) return visibleSteps;
    const out = [...visibleSteps];
    for (const st of steps) {
      if ((st.key === 'package' || st.key === 'packageChoice') && !out.includes(st)) {
        out.push(st);
      }
    }
    out.sort((a, b) => steps.indexOf(a) - steps.indexOf(b));
    return out;
  }, [steps, visibleSteps, answers._fromPackage]);

  const nextIndex = (from: number, ans: WizardAnswers) => {
    for (let i = from + 1; i < steps.length; i += 1) {
      if (isVisible(steps[i], ans)) return i;
    }
    return steps.length;
  };

  const prevIndex = (from: number, ans: WizardAnswers) => {
    const start = from >= steps.length ? steps.length : from;
    for (let i = start - 1; i >= 0; i -= 1) {
      if (isVisible(steps[i], ans)) return i;
    }
    return -1;
  };

  // Auto-advance if current step is hidden (e.g. _fromPackage skips step 0)
  useEffect(() => {
    if (doneResult) return;
    if (stepIdx < steps.length && !isVisible(steps[stepIdx], answers)) {
      setStepIdx(nextIndex(stepIdx, answers));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepIdx, answers, steps, doneResult]);

  const currentStep = stepIdx < steps.length ? steps[stepIdx] : null;
  const isReview = stepIdx >= steps.length;

  const progressPct = useMemo(() => {
    if (doneResult) return 100;
    const total = visibleSteps.length + 1;
    let pos = 0;
    if (isReview) {
      pos = visibleSteps.length;
    } else {
      for (let vi = 0; vi < visibleSteps.length; vi += 1) {
        const si = steps.indexOf(visibleSteps[vi]);
        if (si === stepIdx) {
          pos = vi;
          break;
        }
        if (si < stepIdx) pos = vi + 1;
      }
    }
    return Math.min(100, Math.max(1, Math.round(((pos + 1) / Math.max(1, total)) * 100)));
  }, [doneResult, visibleSteps, isReview, steps, stepIdx]);

  const formatDisplayValue = (st: WizardStepConfig): string => {
    const raw = answers[st.key];
    if (st.type === 'multi') {
      return Array.isArray(raw) ? raw.join(', ') : '';
    }
    return typeof raw === 'string' ? raw : '';
  };

  const validateCurrentStep = (): boolean => {
    if (!currentStep) return true;
    const raw = answers[currentStep.key];

    if (currentStep.customValidate) {
      const customErr = currentStep.customValidate(raw, answers);
      if (customErr) {
        setErrorMsg(customErr);
        return false;
      }
    }

    if (!currentStep.required) return true;

    if (currentStep.type === 'multi') {
      if (!Array.isArray(raw) || raw.length === 0) {
        setErrorMsg('Please complete this step before continuing.');
        return false;
      }
      return true;
    }

    const strVal = typeof raw === 'string' ? raw.trim() : '';
    if (currentStep.type === 'email') {
      if (!strVal || !strVal.includes('@') || !strVal.includes('.')) {
        setErrorMsg('Please enter a valid email address before continuing.');
        return false;
      }
      return true;
    }

    if (strVal.length <= 1) {
      setErrorMsg('Please complete this step before continuing.');
      return false;
    }

    return true;
  };

  const handleNext = () => {
    if (!validateCurrentStep()) return;
    setErrorMsg(null);
    setStepIdx(nextIndex(stepIdx, answers));
  };

  const handlePrev = () => {
    setErrorMsg(null);
    const prev = prevIndex(stepIdx, answers);
    if (prev >= 0) setStepIdx(prev);
  };

  const handleFinalSubmit = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const result = await onSubmit(answers);
      setDoneResult(result || {});
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to submit right now. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const hasPrev = prevIndex(stepIdx, answers) >= 0;
  const isLastVisible = !isReview && nextIndex(stepIdx, answers) >= steps.length;

  // Options for current step
  const stepOptions: WizardOptionObject[] = useMemo(() => {
    if (!currentStep || !currentStep.options) return [];
    const rawOpts =
      typeof currentStep.options === 'function'
        ? currentStep.options(answers)
        : currentStep.options;
    return (rawOpts || []).map(normalizeOption);
  }, [currentStep, answers]);

  const selectedOption = useMemo(() => {
    if (!currentStep || currentStep.type !== 'single') return null;
    const val = answers[currentStep.key];
    return stepOptions.find((o) => o.value === val) || null;
  }, [currentStep, answers, stepOptions]);

  const packageCategories = useMemo(() => {
    if (!currentStep || currentStep.layout !== 'packages') return [];
    const seen: string[] = [];
    for (const opt of stepOptions) {
      if (opt.category && !seen.includes(opt.category)) {
        seen.push(opt.category);
      }
    }
    return seen.length > 1 ? ['All', ...seen] : [];
  }, [currentStep, stepOptions]);

  // Default filter intelligently when entering a package step (e.g. Outdoor if only outdoor shoot selected)
  useEffect(() => {
    if (!currentStep || currentStep.layout !== 'packages') return;
    if (packageCategories.length === 0) {
      setPkgCategoryFilter('All');
      return;
    }
    const types = Array.isArray(answers.type) ? (answers.type as string[]) : [];
    if (
      types.length === 1 &&
      types[0].toLowerCase().includes('outdoor') &&
      packageCategories.includes('Outdoor')
    ) {
      setPkgCategoryFilter('Outdoor');
    } else {
      setPkgCategoryFilter('All');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepIdx, packageCategories.length]);

  const visiblePackageOptions = useMemo(() => {
    if (packageCategories.length === 0 || pkgCategoryFilter === 'All') {
      return stepOptions;
    }
    return stepOptions.filter((opt) => opt.category === pkgCategoryFilter);
  }, [stepOptions, packageCategories, pkgCategoryFilter]);

  // Group package options by group label
  const groupedOptions = useMemo(() => {
    const groups: Array<{ group: string; items: WizardOptionObject[] }> = [];
    for (const opt of visiblePackageOptions) {
      const g = opt.group || '';
      const last = groups[groups.length - 1];
      if (!last || last.group !== g) {
        groups.push({ group: g, items: [opt] });
      } else {
        last.items.push(opt);
      }
    }
    return groups;
  }, [visiblePackageOptions]);

  return (
    <div className={`wiz${className ? ` ${className}` : ''}`}>
      {/* Gold Progress Bar */}
      <div className="wiz-progress">
        <div className="bar">
          <i style={{ width: `${progressPct}%` }} />
        </div>
        <span className="pct tabular-nums">{progressPct}%</span>
      </div>

      {doneResult ? (
        <div className="wiz-done py-4" role="status" aria-live="polite">
          <div className="w-12 h-12 rounded-full bg-[#f2f9f4] border border-[#b7dfc2] text-[#225932] flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
          </div>
          <h3 className="wiz-q">Request Received</h3>
          {doneResult.referenceCode && (
            <div className="inline-block my-3 px-4 py-2 bg-[#F6F6F3] border border-[#E3E3DD] text-sm font-semibold text-[#141414]">
              Reference Code:{' '}
              <span className="text-[#a97a1d] tabular-nums">{doneResult.referenceCode}</span>
            </div>
          )}
          <p className="max-w-md mx-auto leading-relaxed">
            {doneResult.message ||
              'Your request has been received by PK Photography — we will reply as soon as we can.'}{' '}
            Prefer to talk? Call us at <b className="text-[#141414] tabular-nums">{phoneDisplay}</b>.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              className="btn-outline w-full sm:w-auto"
              onClick={() => {
                setAnswers({ ...(initialAnswers || {}) });
                setStepIdx(0);
                setErrorMsg(null);
                setDoneResult(null);
              }}
            >
              Start another request
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Preselected package gold banner (when navigating from a Package Details modal) */}
          {Boolean(answers._fromPackage) && !isReview && (
            <div className="wiz-price-box" style={{ marginTop: 0, marginBottom: '20px' }}>
              <span className="wpb-label">Your selected package</span>
              <span className="wpb-name">
                {String(answers._preselectedDisplay || answers.packageChoice || '')}
              </span>
              <span className="wpb-price">
                {String(answers.packageChoice_price || answers._preselectedPrice || '')}
              </span>
            </div>
          )}

          {isReview ? (
            <>
              <h3 className="wiz-q">Review &amp; send</h3>
              <p className="wiz-hint">{reviewHint}</p>
              <div className="wiz-review">
                {reviewSteps.map((st) => {
                  const val = formatDisplayValue(st);
                  const priceVal = answers[`${st.key}_price`];
                  return (
                    <div key={st.key}>
                      <div className="r-row">
                        <b>{st.label}</b>
                        <span>{val || '—'}</span>
                      </div>
                      {typeof priceVal === 'string' && priceVal && (
                        <div className="r-row price-row">
                          <b>Package price</b>
                          <span>{priceVal}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 bg-[#fef2f2] border border-[#f5c2c0] text-[#9b1c1c] px-4 py-3 text-sm font-medium"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="wiz-nav">
                <button
                  className="btn-outline"
                  type="button"
                  onClick={handlePrev}
                  disabled={submitting}
                >
                  Previous
                </button>
                <span className="spacer" />
                <button
                  className="btn-solid"
                  type="button"
                  onClick={handleFinalSubmit}
                  disabled={submitting}
                >
                  {submitting ? 'Sending…' : submitLabel}
                </button>
              </div>
            </>
          ) : currentStep ? (
            <>
              <h3 className="wiz-q">{getStepText(currentStep.q, answers)}</h3>
              {getStepText(currentStep.hint, answers) && (
                <p className="wiz-hint">{getStepText(currentStep.hint, answers)}</p>
              )}

              {/* Stacked Package Options */}
              {currentStep.layout === 'packages' && currentStep.type === 'single' ? (
                <>
                  {packageCategories.length > 0 && (
                    <div
                      className="flex flex-wrap items-center gap-2 mb-4"
                      role="tablist"
                      aria-label="Filter packages by category"
                    >
                      {packageCategories.map((cat) => {
                        const active = pkgCategoryFilter === cat;
                        return (
                          <button
                            key={cat}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setPkgCategoryFilter(cat)}
                            className={`px-3.5 py-2 min-h-[40px] text-xs font-semibold border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#141414] text-white border-[#141414]'
                                : 'bg-[#F6F6F3] text-[#33322e] border-[#E3E3DD] hover:border-[#141414]'
                            }`}
                          >
                            {cat}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {groupedOptions.length === 0 ? (
                    <p className="text-sm text-[#5F5F5A] py-3">
                      Packages are loading — or choose “{currentStep.skipLabel || 'Decide later'}”
                      below to continue.
                    </p>
                  ) : (
                    <div className="max-h-[380px] overflow-y-auto pr-1 space-y-1">
                      {groupedOptions.map((grp, gIdx) => (
                        <div key={`${grp.group}-${gIdx}`}>
                          {grp.group && <p className="wiz-group-label">{grp.group}</p>}
                          <div className="pkg-opts">
                            {grp.items.map((opt) => {
                              const isSelected = answers[currentStep.key] === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  className={`pkg-opt${isSelected ? ' sel' : ''}`}
                                  onClick={() => {
                                    setAnswers((prev) => {
                                      if (!currentStep.required && prev[currentStep.key] === opt.value) {
                                        const next = { ...prev };
                                        delete next[currentStep.key];
                                        delete next[`${currentStep.key}_price`];
                                        delete next[`${currentStep.key}_id`];
                                        if (currentStep.key === 'packageChoice') {
                                          delete next.package;
                                        }
                                        return next;
                                      }
                                      const next: WizardAnswers = {
                                        ...prev,
                                        [currentStep.key]: opt.value,
                                        [`${currentStep.key}_price`]: opt.price || '',
                                        [`${currentStep.key}_id`]: opt.packageId,
                                      };
                                      if (currentStep.key === 'packageChoice' && opt.category) {
                                        next.package = opt.category;
                                      }
                                      return next;
                                    });
                                    setErrorMsg(null);
                                  }}
                                >
                                  <span className="pkg-opt-name">{opt.label}</span>
                                  {opt.price && <span className="pkg-opt-price">{opt.price}</span>}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {selectedOption && selectedOption.price && (
                    <div className="wiz-price-box">
                      <span className="wpb-label">Selected package price</span>
                      <span className="wpb-name">{selectedOption.label}</span>
                      <span className="wpb-price">{selectedOption.price}</span>
                    </div>
                  )}

                  {currentStep.skipLabel && (
                    <div className="mt-4 pt-3 border-t border-[#E3E3DD]">
                      <button
                        type="button"
                        onClick={() => {
                          const nextAnswers: WizardAnswers = { ...answers };
                          delete nextAnswers[currentStep.key];
                          delete nextAnswers[`${currentStep.key}_price`];
                          delete nextAnswers[`${currentStep.key}_id`];
                          if (currentStep.key === 'packageChoice') {
                            delete nextAnswers.package;
                          }
                          setAnswers(nextAnswers);
                          setErrorMsg(null);
                          setStepIdx(nextIndex(stepIdx, nextAnswers));
                        }}
                        className="w-full min-h-[44px] px-4 py-2.5 bg-[#F6F6F3] hover:bg-[#ebeae4] border border-[#E3E3DD] text-sm font-semibold text-[#141414] transition-colors cursor-pointer text-center"
                      >
                        {currentStep.skipLabel}
                      </button>
                    </div>
                  )}
                </>
              ) : currentStep.type === 'multi' || currentStep.type === 'single' ? (
                <>
                  <div className="wiz-opts">
                    {stepOptions.map((opt) => {
                      const currentVal = answers[currentStep.key];
                      const isSelected =
                        currentStep.type === 'multi'
                          ? Array.isArray(currentVal) && currentVal.includes(opt.value)
                          : currentVal === opt.value;

                      return (
                        <button
                          key={opt.value}
                          type="button"
                          className={`opt-chip${isSelected ? ' sel' : ''}`}
                          onClick={() => {
                            if (currentStep.type === 'multi') {
                              setAnswers((prev) => {
                                const prevArr = Array.isArray(prev[currentStep.key])
                                  ? [...(prev[currentStep.key] as string[])]
                                  : [];
                                const idx = prevArr.indexOf(opt.value);
                                if (idx >= 0) prevArr.splice(idx, 1);
                                else prevArr.push(opt.value);
                                return { ...prev, [currentStep.key]: prevArr };
                              });
                            } else {
                              setAnswers((prev) => {
                                const next: WizardAnswers = {
                                  ...prev,
                                  [currentStep.key]: opt.value,
                                };
                                if (opt.price) next[`${currentStep.key}_price`] = opt.price;
                                else delete next[`${currentStep.key}_price`];

                                // Changing package category resets chosen package
                                if (currentStep.key === 'package' && prev.package !== opt.value) {
                                  delete next.packageChoice;
                                  delete next.packageChoice_price;
                                  delete next.packageChoice_id;
                                }
                                return next;
                              });
                            }
                            setErrorMsg(null);
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  {selectedOption && selectedOption.price && (
                    <div className="wiz-price-box">
                      <span className="wpb-label">Selected package price</span>
                      <span className="wpb-price">{selectedOption.price}</span>
                    </div>
                  )}
                </>
              ) : currentStep.type === 'textarea' ? (
                <textarea
                  placeholder={currentStep.ph || 'Write here…'}
                  aria-invalid={Boolean(errorMsg)}
                  value={typeof answers[currentStep.key] === 'string' ? (answers[currentStep.key] as string) : ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setAnswers((prev) => ({ ...prev, [currentStep.key]: val }));
                    setErrorMsg(null);
                  }}
                />
              ) : (
                <input
                  type={currentStep.type}
                  placeholder={currentStep.ph || ''}
                  autoComplete={currentStep.autocomplete}
                  aria-invalid={Boolean(errorMsg)}
                  value={typeof answers[currentStep.key] === 'string' ? (answers[currentStep.key] as string) : ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setAnswers((prev) => ({ ...prev, [currentStep.key]: val }));
                    setErrorMsg(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleNext();
                    }
                  }}
                />
              )}

              {renderStepExtra && renderStepExtra(currentStep, answers)}

              {errorMsg && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 bg-[#fef2f2] border border-[#f5c2c0] text-[#9b1c1c] px-4 py-3 text-sm font-medium"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="wiz-nav">
                {hasPrev ? (
                  <button className="btn-outline" type="button" onClick={handlePrev}>
                    Previous
                  </button>
                ) : (
                  <span />
                )}
                <span className="spacer" />
                <button className="btn-solid" type="button" onClick={handleNext}>
                  {isLastVisible ? 'Review' : 'Next step'}
                </button>
              </div>
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
