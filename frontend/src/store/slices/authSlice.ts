import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { authApi } from '@/lib/api';
import { IUser } from '@/types';

const setCookie = (token: string, role?: string) => {
  if (typeof document === 'undefined') return;
  document.cookie = `token=${token}; path=/; max-age=${30 * 24 * 60 * 60}; SameSite=Lax`;
  if (role) document.cookie = `role=${role}; path=/; max-age=${30 * 24 * 60 * 60}; SameSite=Lax`;
};

const clearCookie = () => {
  if (typeof document === 'undefined') return;
  document.cookie = 'token=; path=/; max-age=0; SameSite=Lax';
  document.cookie = 'role=; path=/; max-age=0; SameSite=Lax';
};

interface AuthState {
  user: IUser | null;
  token: string | null;
  loading: boolean;
  error: string | null;
  // The store always starts signed out, on the server and in the browser, so the
  // first client render matches the HTML the server sent. The saved session is
  // read from localStorage after mount (see AuthHydrator) and `ready` turns true
  // once that has happened, so nothing redirects to the login screen before the
  // stored session has had a chance to load.
  ready: boolean;
}

const initialState: AuthState = {
  user: null,
  token: null,
  loading: false,
  error: null,
  ready: false,
};

export const login = createAsyncThunk(
  'auth/login',
  async (data: { email: string; password: string }, { rejectWithValue }) => {
    try {
      const response = await authApi.login(data);
      return response.data;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'فشل تسجيل الدخول');
    }
  }
);

export const register = createAsyncThunk(
  'auth/register',
  async (data: { name: string; email: string; password: string; role: string }, { rejectWithValue }) => {
    try {
      const response = await authApi.register(data);
      return response.data;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'فشل إنشاء الحساب');
    }
  }
);

export const googleAuth = createAsyncThunk(
  'auth/googleAuth',
  async (data: { credential: string; role?: string }, { rejectWithValue }) => {
    try {
      const response = await authApi.googleAuth(data);
      return response.data;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'فشل تسجيل الدخول عبر Google');
    }
  }
);

export const fetchUser = createAsyncThunk(
  'auth/fetchUser',
  async (_, { rejectWithValue }) => {
    try {
      const response = await authApi.getMe();
      return response.data;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'فشل تحميل بيانات المستخدم');
    }
  }
);

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    // Puts the session saved in localStorage back into the store after mount.
    rehydrate: (state, action: PayloadAction<{ user: IUser | null; token: string | null }>) => {
      state.user = action.payload.user;
      state.token = action.payload.token;
      state.ready = true;
    },
    logout: (state) => {
      state.user = null;
      state.token = null;
      state.error = null;
      state.ready = true;
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      clearCookie();
    },
    setUser: (state, action: PayloadAction<IUser>) => {
      state.user = action.payload;
      localStorage.setItem('user', JSON.stringify(action.payload));
    },
    clearError: (state) => {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(login.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(login.fulfilled, (state, action) => {
        state.loading = false;
        state.ready = true;
        state.user = action.payload.user;
        state.token = action.payload.token;
        localStorage.setItem('token', action.payload.token);
        localStorage.setItem('user', JSON.stringify(action.payload.user));
        setCookie(action.payload.token, action.payload.user?.role);
      })
      .addCase(login.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
      .addCase(register.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(register.fulfilled, (state, action) => {
        state.loading = false;
        state.ready = true;
        state.user = action.payload.user;
        state.token = action.payload.token;
        localStorage.setItem('token', action.payload.token);
        localStorage.setItem('user', JSON.stringify(action.payload.user));
        setCookie(action.payload.token, action.payload.user?.role);
      })
      .addCase(register.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
      .addCase(googleAuth.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(googleAuth.fulfilled, (state, action) => {
        state.loading = false;
        state.ready = true;
        state.user = action.payload.user;
        state.token = action.payload.token;
        localStorage.setItem('token', action.payload.token);
        localStorage.setItem('user', JSON.stringify(action.payload.user));
        setCookie(action.payload.token, action.payload.user?.role);
      })
      .addCase(googleAuth.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
      .addCase(fetchUser.fulfilled, (state, action) => {
        state.user = action.payload.user;
        if (action.payload.profile) {
          state.user = { ...state.user!, ...action.payload.profile };
        }
      });
  },
});

export const { rehydrate, logout, setUser, clearError } = authSlice.actions;
export default authSlice.reducer;
