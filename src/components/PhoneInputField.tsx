import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  CountryCode,
  getCountryCallingCode,
  parsePhoneNumberFromString,
} from 'libphonenumber-js';
import { useTheme } from '../theme/ThemeContext';

export interface PhoneValue {
  fullNumber: string;
  countryCode: CountryCode;
  callingCode: string;
  nationalNumber: string;
  formatted: string;
  isValid: boolean;
}

interface PhoneInputFieldProps {
  value?: string;
  onChangePhone: (phone: PhoneValue) => void;
  defaultCountry?: CountryCode;
  label?: string;
  placeholder?: string;
  required?: boolean;
  error?: string;
  disabled?: boolean;
}

export interface CountryMeta {
  code: CountryCode;
  name: string;
  callingCode: string;
  callingDigits: string;
  flag: string;
}

const COUNTRY_MAX_DIGITS: Record<string, number> = {
  IT: 11,
  BD: 10,
  GB: 10,
  US: 10,
  CA: 10,
  AE: 9,
  SA: 9,
  QA: 8,
  IN: 10,
  PK: 10,
  FR: 9,
  DE: 11,
  ES: 9,
  MY: 10,
  SG: 8,
  TR: 10,
  AU: 9,
  CH: 9,
  NL: 9,
  SE: 9,
};

export const COUNTRIES_LIST: CountryMeta[] = [
  { code: 'IT', name: 'Italy', callingCode: '+39', callingDigits: '39', flag: '🇮🇹' },
  { code: 'BD', name: 'Bangladesh', callingCode: '+880', callingDigits: '880', flag: '🇧🇩' },
  { code: 'GB', name: 'United Kingdom', callingCode: '+44', callingDigits: '44', flag: '🇬🇧' },
  { code: 'US', name: 'United States', callingCode: '+1', callingDigits: '1', flag: '🇺🇸' },
  { code: 'DE', name: 'Germany', callingCode: '+49', callingDigits: '49', flag: '🇩🇪' },
  { code: 'FR', name: 'France', callingCode: '+33', callingDigits: '33', flag: '🇫🇷' },
  { code: 'ES', name: 'Spain', callingCode: '+34', callingDigits: '34', flag: '🇪🇸' },
  { code: 'AE', name: 'United Arab Emirates', callingCode: '+971', callingDigits: '971', flag: '🇦🇪' },
  { code: 'SA', name: 'Saudi Arabia', callingCode: '+966', callingDigits: '966', flag: '🇸🇦' },
  { code: 'QA', name: 'Qatar', callingCode: '+974', callingDigits: '974', flag: '🇶🇦' },
  { code: 'IN', name: 'India', callingCode: '+91', callingDigits: '91', flag: '🇮🇳' },
  { code: 'PK', name: 'Pakistan', callingCode: '+92', callingDigits: '92', flag: '🇵🇰' },
  { code: 'CA', name: 'Canada', callingCode: '+1', callingDigits: '1', flag: '🇨🇦' },
  { code: 'CH', name: 'Switzerland', callingCode: '+41', callingDigits: '41', flag: '🇨🇭' },
  { code: 'NL', name: 'Netherlands', callingCode: '+31', callingDigits: '31', flag: '🇳🇱' },
  { code: 'SE', name: 'Sweden', callingCode: '+46', callingDigits: '46', flag: '🇸🇪' },
  { code: 'AU', name: 'Australia', callingCode: '+61', callingDigits: '61', flag: '🇦🇺' },
  { code: 'MY', name: 'Malaysia', callingCode: '+60', callingDigits: '60', flag: '🇲🇾' },
  { code: 'SG', name: 'Singapore', callingCode: '+65', callingDigits: '65', flag: '🇸🇬' },
  { code: 'TR', name: 'Turkey', callingCode: '+90', callingDigits: '90', flag: '🇹🇷' },
];

export function sanitizeNationalDigits(
  input: string,
  countryCode: string,
  callingDigits: string,
): string {
  if (!input) return '';
  const trimmed = input.trim();
  const hasIntlPrefix = trimmed.startsWith('+') || trimmed.startsWith('00');
  let digits = input.replace(/\D/g, '');
  if (trimmed.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (hasIntlPrefix && callingDigits && digits.startsWith(callingDigits)) {
    digits = digits.slice(callingDigits.length);
  }
  digits = digits.replace(/^0+/, '');
  const max = COUNTRY_MAX_DIGITS[countryCode] || 11;
  return digits.slice(0, max);
}

export function formatNationalForDisplay(digits: string, countryCode: string): string {
  if (!digits) return '';
  if (countryCode === 'BD') {
    if (digits.length <= 4) return digits;
    if (digits.length <= 7) return `${digits.slice(0, 4)} ${digits.slice(4)}`;
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
}

export function detectCountryFromPhone(phoneStr: string): CountryMeta | null {
  if (!phoneStr) return null;
  const cleaned = phoneStr.trim();
  const sorted = [...COUNTRIES_LIST].sort((a, b) => b.callingDigits.length - a.callingDigits.length);
  for (const c of sorted) {
    if (cleaned.startsWith(c.callingCode) || cleaned.startsWith(`+${c.callingDigits}`)) {
      return c;
    }
  }
  return null;
}

export function validatePhoneNumber(
  digits: string,
  country: CountryMeta,
): { isValid: boolean; fullNumber: string } {
  if (!digits) {
    return { isValid: false, fullNumber: '' };
  }

  const fullNumber = `${country.callingCode}${digits}`;
  let isValid = false;
  let finalE164 = fullNumber;

  try {
    const parsed = parsePhoneNumberFromString(fullNumber, country.code);
    if (parsed) {
      isValid = parsed.isValid();
      if (parsed.number) finalE164 = parsed.number;
    }
  } catch {}

  if (country.code === 'BD') {
    isValid = digits.length === 10 && digits.startsWith('1');
  } else if (country.code === 'IT') {
    isValid = (digits.length === 9 || digits.length === 10) && digits.startsWith('3');
  }

  return { isValid, fullNumber: finalE164 };
}

export const PhoneInputField: React.FC<PhoneInputFieldProps> = ({
  value = '',
  onChangePhone,
  defaultCountry = 'IT',
  label = 'Phone (optional)',
  placeholder = '345 678 9012',
  required = false,
  error,
  disabled = false,
}) => {
  const { isDark } = useTheme();
  const [selectedCountry, setSelectedCountry] = useState<CountryCode>(() => {
    if (value) {
      const detected = detectCountryFromPhone(value);
      if (detected) return detected.code;
    }
    return defaultCountry;
  });

  const [rawNational, setRawNational] = useState('');
  const [formattedDisplay, setFormattedDisplay] = useState('');
  const [countryPickerOpen, setCountryPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isTouched, setIsTouched] = useState(false);
  const lastEmittedValueRef = useRef<string | undefined>(undefined);
  const selectedCountryRef = useRef<CountryCode>(selectedCountry);
  selectedCountryRef.current = selectedCountry;

  const palette = {
    label: isDark ? '#CBD5E1' : '#334155',
    inputBg: isDark ? '#0F1524' : '#F8FAFC',
    inputBorder: isDark ? '#24304D' : '#E2E8F0',
    cardBg: isDark ? '#131A2A' : '#FFFFFF',
    divider: isDark ? '#24304D' : '#E2E8F0',
    text: isDark ? '#FFFFFF' : '#0B1220',
    muted: isDark ? '#64748B' : '#94A3B8',
    primary: isDark ? '#5B7CFF' : '#2D5BFF',
    activeBg: isDark ? '#1B2547' : '#EFF4FF',
    emerald: '#10B981',
    rose: '#EF4444',
  };

  const currentCountry = useMemo(() => {
    const found = COUNTRIES_LIST.find((c) => c.code === selectedCountry);
    if (found) return found;
    try {
      const code = getCountryCallingCode(selectedCountry);
      return {
        code: selectedCountry,
        name: selectedCountry,
        callingCode: `+${code}`,
        callingDigits: String(code),
        flag: '🌐',
      };
    } catch {
      return {
        code: selectedCountry,
        name: selectedCountry,
        callingCode: '+39',
        callingDigits: '39',
        flag: '🇮🇹',
      };
    }
  }, [selectedCountry]);

  useEffect(() => {
    if (lastEmittedValueRef.current !== undefined && value === lastEmittedValueRef.current) {
      return;
    }
    lastEmittedValueRef.current = value;

    if (!value) {
      setRawNational('');
      setFormattedDisplay('');
      return;
    }

    const detected = detectCountryFromPhone(value);
    const activeCode = detected ? detected.code : selectedCountryRef.current;
    if (detected && detected.code !== selectedCountryRef.current) {
      setSelectedCountry(detected.code);
    }

    const activeCountryMeta = COUNTRIES_LIST.find((c) => c.code === activeCode);
    let callingDigits = activeCountryMeta?.callingDigits ?? '';
    if (!callingDigits) {
      try {
        callingDigits = String(getCountryCallingCode(activeCode));
      } catch {
        callingDigits = '39';
      }
    }

    const clean = sanitizeNationalDigits(value, activeCode, callingDigits);
    setRawNational(clean);
    setFormattedDisplay(formatNationalForDisplay(clean, activeCode));
  }, [value]);

  const handleTextChange = (text: string) => {
    setIsTouched(true);

    const cleanDigits = sanitizeNationalDigits(text, selectedCountry, currentCountry.callingDigits);
    setRawNational(cleanDigits);

    if (!cleanDigits) {
      setFormattedDisplay('');
      lastEmittedValueRef.current = '';
      onChangePhone({
        fullNumber: '',
        countryCode: selectedCountry,
        callingCode: currentCountry.callingCode,
        nationalNumber: '',
        formatted: '',
        isValid: false,
      });
      return;
    }

    const formatted = formatNationalForDisplay(cleanDigits, selectedCountry);
    setFormattedDisplay(formatted);
    const { isValid, fullNumber } = validatePhoneNumber(cleanDigits, currentCountry);
    lastEmittedValueRef.current = fullNumber;

    onChangePhone({
      fullNumber,
      countryCode: selectedCountry,
      callingCode: currentCountry.callingCode,
      nationalNumber: cleanDigits,
      formatted: `${currentCountry.callingCode} ${formatted}`,
      isValid,
    });
  };

  const handleSelectCountry = (country: CountryMeta) => {
    setIsTouched(true);
    setSelectedCountry(country.code);
    setCountryPickerOpen(false);
    setSearchQuery('');

    if (rawNational) {
      const clean = sanitizeNationalDigits(rawNational, country.code, country.callingDigits);
      setRawNational(clean);
      const formatted = formatNationalForDisplay(clean, country.code);
      setFormattedDisplay(formatted);

      const { isValid, fullNumber } = validatePhoneNumber(clean, country);
      lastEmittedValueRef.current = fullNumber;
      onChangePhone({
        fullNumber,
        countryCode: country.code,
        callingCode: country.callingCode,
        nationalNumber: clean,
        formatted: `${country.callingCode} ${formatted}`,
        isValid,
      });
    } else {
      lastEmittedValueRef.current = '';
      onChangePhone({
        fullNumber: '',
        countryCode: country.code,
        callingCode: country.callingCode,
        nationalNumber: '',
        formatted: '',
        isValid: false,
      });
    }
  };

  const filteredCountries = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return COUNTRIES_LIST;
    return COUNTRIES_LIST.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.callingCode.includes(q) ||
        c.code.toLowerCase().includes(q),
    );
  }, [searchQuery]);

  const validationResult = useMemo(() => {
    if (!rawNational) return null;
    return validatePhoneNumber(rawNational, currentCountry);
  }, [rawNational, currentCountry]);

  const showErrorBorder =
    Boolean(error) || (isTouched && Boolean(validationResult) && !validationResult?.isValid);

  return (
    <View style={styles.container}>
      {Boolean(label) && (
        <View style={styles.labelRow}>
          <Text style={[styles.label, { color: palette.label }]}>
            {label} {required && <Text style={{ color: palette.rose }}>*</Text>}
          </Text>
          {validationResult && (
            <View style={styles.statusIndicator}>
              <Ionicons
                name={validationResult.isValid ? 'checkmark-circle' : 'alert-circle'}
                size={14}
                color={validationResult.isValid ? palette.emerald : palette.rose}
              />
              <Text
                style={[
                  styles.statusText,
                  { color: validationResult.isValid ? palette.emerald : palette.rose },
                ]}
              >
                {validationResult.isValid ? 'Valid format' : `Invalid for ${currentCountry.name}`}
              </Text>
            </View>
          )}
        </View>
      )}

      <View
        style={[
          styles.inputRow,
          {
            backgroundColor: palette.inputBg,
            borderColor: showErrorBorder ? palette.rose : palette.inputBorder,
          },
        ]}
      >
        <TouchableOpacity
          style={styles.countryPickerBtn}
          onPress={() => setCountryPickerOpen((prev) => !prev)}
          disabled={disabled}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={`Select country code ${currentCountry.callingCode}`}
        >
          <Text style={styles.countryFlag}>{currentCountry.flag}</Text>
          <Text style={[styles.callingCodeText, { color: palette.text }]}>
            {currentCountry.callingCode}
          </Text>
          <Ionicons
            name={countryPickerOpen ? 'chevron-up' : 'chevron-down'}
            size={14}
            color={palette.muted}
            style={{ marginLeft: 4 }}
          />
        </TouchableOpacity>

        <View style={[styles.divider, { backgroundColor: palette.divider }]} />

        <TextInput
          style={[styles.textInput, { color: palette.text }]}
          value={formattedDisplay}
          onChangeText={handleTextChange}
          placeholder={placeholder}
          placeholderTextColor={palette.muted}
          keyboardType="phone-pad"
          editable={!disabled}
          autoCorrect={false}
          maxLength={
            COUNTRY_MAX_DIGITS[selectedCountry] ? COUNTRY_MAX_DIGITS[selectedCountry] + 4 : 15
          }
        />

        {rawNational.length > 0 && (
          <TouchableOpacity
            style={styles.clearBtn}
            onPress={() => handleTextChange('')}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="close-circle" size={16} color={palette.muted} />
          </TouchableOpacity>
        )}
      </View>

      {error ? <Text style={[styles.errorText, { color: palette.rose }]}>{error}</Text> : null}

      {countryPickerOpen && (
        <View
          style={[
            styles.dropdownCard,
            { backgroundColor: palette.cardBg, borderColor: palette.inputBorder },
          ]}
        >
          <View
            style={[
              styles.searchBar,
              { backgroundColor: palette.inputBg, borderBottomColor: palette.divider },
            ]}
          >
            <Ionicons name="search" size={15} color={palette.primary} style={{ marginRight: 6 }} />
            <TextInput
              style={[styles.searchInput, { color: palette.text }]}
              placeholder="Search country or code (+39, +880)..."
              placeholderTextColor={palette.muted}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCorrect={false}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={14} color={palette.muted} />
              </TouchableOpacity>
            )}
          </View>

          <ScrollView
            style={{ maxHeight: 200 }}
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
          >
            {filteredCountries.map((item) => {
              const isSelected = item.code === selectedCountry;
              return (
                <TouchableOpacity
                  key={item.code}
                  style={[
                    styles.countryItem,
                    { borderBottomColor: palette.divider },
                    isSelected && { backgroundColor: palette.activeBg },
                  ]}
                  onPress={() => handleSelectCountry(item)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.itemFlag}>{item.flag}</Text>
                  <Text style={[styles.itemName, { color: palette.text }]}>{item.name}</Text>
                  <Text style={[styles.itemCode, { color: palette.muted }]}>{item.callingCode}</Text>
                  {isSelected && (
                    <Ionicons
                      name="checkmark-circle"
                      size={16}
                      color={palette.primary}
                      style={{ marginLeft: 6 }}
                    />
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginTop: 14,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  statusIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '600',
  },
  inputRow: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  countryPickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  countryFlag: {
    fontSize: 18,
    marginRight: 6,
  },
  callingCodeText: {
    fontSize: 14,
    fontWeight: '700',
  },
  divider: {
    width: 1,
    height: 22,
    marginHorizontal: 8,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: Platform.OS === 'ios' ? 8 : 4,
  },
  clearBtn: {
    padding: 4,
  },
  errorText: {
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 4,
  },
  dropdownCard: {
    marginTop: 6,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 40,
    borderBottomWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
  },
  countryItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  itemFlag: {
    fontSize: 17,
    marginRight: 10,
  },
  itemName: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '500',
  },
  itemCode: {
    fontSize: 13,
    fontWeight: '600',
  },
});
