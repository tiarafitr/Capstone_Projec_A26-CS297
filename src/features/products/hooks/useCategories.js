import { useCallback, useEffect, useState } from 'react';
import { mapErrorMessage } from '../../../utils/mapErrorMessage.js';
import { activeCategoryService } from '../services/index.js';

function useCategories() {
  const [categories, setCategories] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchCategories = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await activeCategoryService.getCategories();
      setCategories(data);
    } catch (requestError) {
      setError(mapErrorMessage(requestError));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  const createCategory = useCallback(async (data) => {
    const result = await activeCategoryService.createCategory(data);
    await fetchCategories();
    return result;
  }, [fetchCategories]);

  const updateCategory = useCallback(async (id, data) => {
    const result = await activeCategoryService.updateCategory(id, data);
    await fetchCategories();
    return result;
  }, [fetchCategories]);

  const deleteCategory = useCallback(async (id) => {
    await activeCategoryService.deleteCategory(id);
    await fetchCategories();
  }, [fetchCategories]);

  return {
    categories,
    isLoading,
    error,
    refetch: fetchCategories,
    createCategory,
    updateCategory,
    deleteCategory,
  };
}

export default useCategories;
