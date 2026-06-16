import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { appointmentApi } from '@/lib/api';
import { IAppointment } from '@/types';

interface AppointmentState {
  appointments: IAppointment[];
  loading: boolean;
  error: string | null;
  pagination: { page: number; limit: number; total: number; pages: number } | null;
}

const initialState: AppointmentState = {
  appointments: [],
  loading: false,
  error: null,
  pagination: null,
};

export const fetchMyAppointments = createAsyncThunk(
  'appointments/fetchMy',
  async (params: Record<string, string | number> | undefined, { rejectWithValue }) => {
    try {
      const response = await appointmentApi.getMyAppointments(params);
      return response.data;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'فشل تحميل المواعيد');
    }
  }
);

const appointmentSlice = createSlice({
  name: 'appointments',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchMyAppointments.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(fetchMyAppointments.fulfilled, (state, action) => {
        state.loading = false;
        state.appointments = action.payload.appointments;
        state.pagination = action.payload.pagination;
      })
      .addCase(fetchMyAppointments.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      });
  },
});

export default appointmentSlice.reducer;
