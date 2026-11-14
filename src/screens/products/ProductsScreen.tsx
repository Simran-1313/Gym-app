import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CommonActions, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';

import { getProducts } from '../../services/pos.service';
import { Product } from '../../types';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { AnimatedChip } from '../../components/ui/AnimatedChip';
import { EmptyState } from '../../components/ui/EmptyState';
import { ICON, INPUT, RADIUS, SPACING, TYPOGRAPHY } from '../../config/theme';
import { SearchField } from '../../components/ui/SearchField';
import { Skeleton, SkeletonBlock } from '../../components/ui/SkeletonLoader';
import { useBottomSpace } from '../../hooks/useBottomSpace';
import { userMessage } from '../../utils/userMessage';
import { ProductsStackParams } from '../../navigation/AppNavigator';
import { AnimatedScreen } from '../../components/ui/AnimatedScreen';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { GlassCard } from '../../components/ui/GlassCard';
import { GlassOverlay } from '../../components/ui/GlassOverlay';
import { StaggerItem } from '../../components/ui/StaggerItem';
import { useThemeColors } from '../../hooks/useThemeColors';

const GUTTER = SPACING.gutter;
const GRID_GAP = SPACING.md - 4;
/** Below this, the prototype swaps the category tag for a scarcity tag. */
const LOW_STOCK = 3;

const formatPrice = (price: number) =>
  `₹${price.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

type ThemeColorSet = ReturnType<typeof useThemeColors>;

/**
 * `.product-tag` — one pill, top-left of the thumbnail. The prototype shows
 * three states (recommended / low stock / out of stock); the only stock signal
 * the API gives us is `inStock` + `stock`, so the neutral teal slot carries the
 * product's category rather than a recommendation we have no data for.
 */
const productTag = (
  product: Product,
  colors: ThemeColorSet,
): { label: string; color: string; background: string } | null => {
  if (!product.inStock) {
    return { label: 'Out of stock', color: colors.danger, background: `${colors.danger}24` };
  }
  if (product.stock > 0 && product.stock <= LOW_STOCK) {
    return { label: `${product.stock} left`, color: colors.warning, background: `${colors.warning}29` };
  }
  if (product.category) {
    return { label: product.category, color: colors.primary, background: colors.primarySoft };
  }
  return null;
};

interface ProductCardProps {
  product: Product;
  index: number;
  width: number;
  onPress: (id: string) => void;
  onAskTrainer: (product: Product) => void;
}

const ProductCard: React.FC<ProductCardProps> = ({ product, index, width, onPress, onAskTrainer }) => {
  const colors = useThemeColors();
  const tag = productTag(product, colors);

  return (
    <StaggerItem index={index} style={{ width }}>
      <Pressable
        onPress={() => onPress(product.id)}
        style={({ pressed }) => (pressed ? styles.cardPressed : null)}
        accessibilityRole="button"
        accessibilityLabel={`${product.name}, ${formatPrice(product.price)}${tag ? `, ${tag.label}` : ''}`}
      >
        <GlassCard noPadding innerStyle={styles.cardInner}>
          {/* `.product-img` — 96px tall, 16px radius, tag pinned top-left */}
          <View style={styles.imageWrap}>
            {product.imageUrl ? (
              <Image source={{ uri: product.imageUrl }} style={styles.image} resizeMode="cover" />
            ) : (
              <LinearGradient
                colors={[colors.inset, colors.surface]}
                start={{ x: 0.25, y: 0 }}
                end={{ x: 0.75, y: 1 }}
                style={styles.imagePlaceholder}
              >
                <Ionicons name="cube-outline" size={ICON.xl} color={colors.textFaint} />
              </LinearGradient>
            )}

            {tag ? (
              <View style={[styles.tag, { backgroundColor: tag.background }]}>
                <Text style={[styles.tagText, { color: tag.color }]} numberOfLines={1}>
                  {tag.label}
                </Text>
              </View>
            ) : null}
          </View>

          <Text style={[styles.productName, { color: colors.text }]} numberOfLines={2}>
            {product.name}
          </Text>
          <Text style={[styles.price, { color: colors.text }]}>{formatPrice(product.price)}</Text>

          {/* Hairline pill on overlayBorder (AnimatedButton's ghost uses a
              different border token, so this stays local to keep its look). */}
          <Pressable
            disabled={!product.inStock}
            onPress={() => onAskTrainer(product)}
            accessibilityRole="button"
            accessibilityLabel={`Ask a trainer about ${product.name}`}
            accessibilityState={{ disabled: !product.inStock }}
            style={({ pressed }) => [
              styles.ghostBtn,
              { borderColor: colors.overlayBorder },
              !product.inStock && styles.ghostBtnDisabled,
              pressed && styles.ghostBtnPressed,
            ]}
          >
            <Text style={[styles.ghostLabel, { color: colors.text }]}>Ask Trainer</Text>
          </Pressable>
        </GlassCard>
      </Pressable>
    </StaggerItem>
  );
};

export const ProductsScreen: React.FC = () => {
  const nav = useNavigation<NativeStackNavigationProp<ProductsStackParams>>();
  const bottomSpace = useBottomSpace('screen');
  const { width: windowWidth } = useWindowDimensions();
  const colors = useThemeColors();

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [askProduct, setAskProduct] = useState<Product | null>(null);

  const cardWidth = Math.floor((windowWidth - GUTTER * 2 - GRID_GAP) / 2);

  // The filter row has to stay put once a filter is applied, so the chip set is
  // accumulated across responses instead of derived from the filtered page
  // (deriving it made every other chip disappear on the first tap).
  const seenCategories = useRef<Set<string>>(new Set());
  const [categories, setCategories] = useState<string[]>([]);

  const rememberCategories = useCallback((list: Product[]) => {
    let added = false;
    list.forEach((p) => {
      if (p.category && !seenCategories.current.has(p.category)) {
        seenCategories.current.add(p.category);
        added = true;
      }
    });
    if (added) setCategories(Array.from(seenCategories.current).sort());
  }, []);

  const load = useCallback(
    async (pageNum = 1, append = false) => {
      try {
        setError(null);
        const result = await getProducts({
          page: pageNum,
          limit: 20,
          search: searchQuery.trim() || undefined,
          category: selectedCategory ?? undefined,
          sortBy: 'name_asc',
        });
        rememberCategories(result.products);
        setProducts((prev) => (append ? [...prev, ...result.products] : result.products));
        setPage(pageNum);
        setHasNext(result.meta.hasNext);
      } catch (err: unknown) {
        setError(userMessage(err, 'Products didn’t load. Check your connection and try again.'));
      }
    },
    [searchQuery, selectedCategory, rememberCategories],
  );

  useEffect(() => {
    setLoading(true);
    load(1).finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load(1);
    setRefreshing(false);
  }, [load]);

  const onLoadMore = useCallback(async () => {
    if (!hasNext || loadingMore) return;
    setLoadingMore(true);
    await load(page + 1, true);
    setLoadingMore(false);
  }, [hasNext, loadingMore, load, page]);

  // There is no "notify a trainer" endpoint, so the prototype's Ask Trainer
  // action hands the member to the real Messages thread rather than firing a
  // confirmation for something that never happened.
  const openMessages = useCallback(() => {
    setAskProduct(null);
    nav.dispatch(CommonActions.navigate({ name: 'MainTabs', params: { screen: 'Chat' } }));
  }, [nav]);

  const chips = useMemo(() => [null, ...categories], [categories]);

  // While loading, the header, search and filter chips stay where they are;
  // only the grid shows placeholders, so a filter tap never blanks the screen.
  const gridSkeleton = (
    <Skeleton style={styles.skeletonGrid}>
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={{ width: cardWidth, gap: SPACING.sm }}>
          <SkeletonBlock height={96} radius={RADIUS.md} />
          <SkeletonBlock width="80%" height={12} />
          <SkeletonBlock width="40%" height={12} />
          <SkeletonBlock height={INPUT.hitTarget} radius={RADIUS.full} />
        </View>
      ))}
    </Skeleton>
  );

  return (
    <AnimatedScreen>
      <ScreenHeader
        title="Products"
        onBack={nav.canGoBack() ? () => nav.goBack() : undefined}
      />
      <FlatList
        style={styles.root}
        contentContainerStyle={{
          paddingHorizontal: GUTTER,
          paddingTop: SPACING.sm,
          paddingBottom: bottomSpace,
        }}
        columnWrapperStyle={styles.row}
        numColumns={2}
        data={loading ? [] : products}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        onEndReached={onLoadMore}
        onEndReachedThreshold={0.3}
        ListHeaderComponent={
          <View>
            <SearchField
              value={search}
              onChangeText={(t) => {
                setSearch(t);
                if (!t) setSearchQuery('');
              }}
              onSubmitEditing={() => setSearchQuery(search)}
              placeholder="Search products…"
              style={styles.searchBar}
            />

            {/* `.filter-row` — horizontally scrolling pills */}
            {categories.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRow}
                style={styles.filterRowOuter}
              >
                {chips.map((cat, i) => (
                  <AnimatedChip
                    key={cat ?? '__all'}
                    index={i}
                    label={cat ?? 'All'}
                    selected={selectedCategory === cat}
                    onPress={() => setSelectedCategory(cat)}
                    palette={{
                      selectedBg: colors.primarySoft,
                      selectedBorder: colors.primaryBorder,
                      selectedText: colors.primary,
                      idleBg: colors.surface,
                      idleBorder: colors.cardBorder,
                      idleText: colors.textSecondary,
                    }}
                  />
                ))}
              </ScrollView>
            ) : (
              <View style={styles.headerSpacer} />
            )}

            {error && !loading ? (
              <EmptyState
                icon="warning-outline"
                title="Couldn’t load products"
                subtitle={error}
                actionLabel="Try Again"
                onAction={() => {
                  setLoading(true);
                  load(1).finally(() => setLoading(false));
                }}
              />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          loading ? (
            gridSkeleton
          ) : !error ? (
            <EmptyState
              icon="bag-handle-outline"
              title="The shelves are being stocked"
              subtitle="Supplements, apparel and gear from your gym will show up here. Looking for something specific? Your trainer can help."
              actionLabel="Ask a Trainer"
              onAction={openMessages}
            />
          ) : null
        }
        renderItem={({ item, index }) => (
          <ProductCard
            product={item}
            index={index}
            width={cardWidth}
            onPress={(id) => nav.navigate('ProductDetail', { productId: id })}
            onAskTrainer={setAskProduct}
          />
        )}
        ListFooterComponent={
          loadingMore ? (
            <View style={styles.footer}>
              <LoadingSpinner />
            </View>
          ) : null
        }
      />

      <GlassOverlay
        visible={askProduct !== null}
        title="Ask your trainer"
        message={
          askProduct
            ? `Open Messages to ask your trainer about ${askProduct.name} before you collect it at the counter.`
            : ''
        }
        confirmLabel="Open Messages"
        cancelLabel="Not now"
        onConfirm={openMessages}
        onCancel={() => setAskProduct(null)}
      />
    </AnimatedScreen>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  row: { gap: GRID_GAP, marginBottom: GRID_GAP },
  headerSpacer: { height: 2 },
  skeletonGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: GRID_GAP },

  searchBar: { marginBottom: SPACING.md - 2 },

  filterRowOuter: { marginHorizontal: -GUTTER },
  filterRow: { gap: SPACING.sm, paddingHorizontal: GUTTER, paddingTop: SPACING.xs, paddingBottom: SPACING.md },

  cardPressed: { transform: [{ scale: 0.975 }] },
  /* GlassCard always pads its children in an inner View, so the card's own
     padding belongs on innerStyle, never style. */
  cardInner: { padding: SPACING.md - 4 },

  imageWrap: { height: 96, borderRadius: RADIUS.md, marginBottom: SPACING.sm + 2, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  imagePlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  tag: {
    position: 'absolute',
    top: SPACING.sm,
    left: SPACING.sm,
    maxWidth: '86%',
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.full,
  },
  tagText: { ...TYPOGRAPHY.micro, letterSpacing: 0 },

  productName: { ...TYPOGRAPHY.label, fontFamily: TYPOGRAPHY.captionStrong.fontFamily, lineHeight: 18, marginBottom: SPACING.xs + 2 },
  price: { ...TYPOGRAPHY.cardTitle, fontFamily: TYPOGRAPHY.sheetTitle.fontFamily, marginBottom: SPACING.sm + 2 },

  ghostBtn: {
    borderWidth: 1,
    borderRadius: RADIUS.full,
    minHeight: INPUT.hitTarget,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  ghostBtnDisabled: { opacity: 0.4 },
  ghostBtnPressed: { transform: [{ scale: 0.97 }] },
  ghostLabel: TYPOGRAPHY.captionStrong,

  footer: { paddingVertical: SPACING.md },
});
