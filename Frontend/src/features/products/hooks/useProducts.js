import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mapErrorMessage } from '../../../utils/mapErrorMessage.js';
import { activeProductService } from '../services/index.js';

function useProducts() {
  const [allProducts, setAllProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchText, setSearchText] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const latestRequestId = useRef(0);

  const fetchProducts = useCallback(async () => {
    const requestId = ++latestRequestId.current;
    setIsLoading(true);
    setError(null);

    try {
      const data = await activeProductService.getProducts({
        search: searchText || undefined,
        categoryId: selectedCategoryId || undefined,
      });
      if (requestId === latestRequestId.current) {
        setAllProducts(data);
      }
    } catch (requestError) {
      if (requestId === latestRequestId.current) {
        setError(mapErrorMessage(requestError));
      }
    } finally {
      if (requestId === latestRequestId.current) {
        setIsLoading(false);
      }
    }
  }, [searchText, selectedCategoryId]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  const createProduct = useCallback(async (data) => {
    const result = await activeProductService.createProduct(data);
    await fetchProducts();
    return result;
  }, [fetchProducts]);

  const updateProduct = useCallback(async (id, data) => {
    const result = await activeProductService.updateProduct(id, data);
    await fetchProducts();
    return result;
  }, [fetchProducts]);

  const deleteProduct = useCallback(async (id) => {
    await activeProductService.deleteProduct(id);
    await fetchProducts();
  }, [fetchProducts]);

  const filteredProducts = useMemo(() => {
    if (!searchText && !selectedCategoryId) return allProducts;
    const normalizedSearch = searchText.toLowerCase();
    return allProducts.filter((product) => {
      const matchesSearch = !normalizedSearch
        || product.name.toLowerCase().includes(normalizedSearch);
      const matchesCategory = !selectedCategoryId
        || product.categoryId === selectedCategoryId;
      return matchesSearch && matchesCategory;
    });
  }, [allProducts, searchText, selectedCategoryId]);

  return {
    products: filteredProducts,
    isLoading,
    error,
    refetch: fetchProducts,
    searchText,
    setSearchText,
    selectedCategoryId,
    setSelectedCategoryId,
    createProduct,
    updateProduct,
    deleteProduct,
  };
}

export default useProducts;
